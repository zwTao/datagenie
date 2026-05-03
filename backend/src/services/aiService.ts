import { GoogleGenerativeAI } from '@google/generative-ai';
import { ColumnStat, ChatMessage } from '../types';
import { config } from '../config';

const GEMINI_MODEL = "gemini-2.5-flash";
const DEEPSEEK_MODEL = "deepseek-chat";

async function callDeepSeek(prompt: string, systemPrompt?: string): Promise<string> {
  const messages: any[] = systemPrompt
    ? [{ role: 'system', content: systemPrompt }, { role: 'user', content: prompt }]
    : [{ role: 'user', content: prompt }];

  const response = await fetch(`${config.deepseekBaseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${config.deepseekApiKey}`,
    },
    body: JSON.stringify({
      model: DEEPSEEK_MODEL,
      messages,
      temperature: 0.3,
      max_tokens: 2048,
    }),
  });

  if (!response.ok) {
    throw new Error(`DeepSeek API error: ${response.status}`);
  }

  const data = await response.json();
  return data.choices?.[0]?.message?.content || '';
}

async function callDeepSeekJSON(prompt: string): Promise<string> {
  const response = await fetch(`${config.deepseekBaseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${config.deepseekApiKey}`,
    },
    body: JSON.stringify({
      model: DEEPSEEK_MODEL,
      messages: [
        { role: 'system', content: '你是一个数据科学助手。请始终返回有效的JSON，不要包含markdown代码块标记。' },
        { role: 'user', content: prompt },
      ],
      temperature: 0.1,
      max_tokens: 4096,
    }),
  });

  if (!response.ok) {
    throw new Error(`DeepSeek API error: ${response.status}`);
  }

  const data = await response.json();
  return data.choices?.[0]?.message?.content || '';
}

export const generateDatasetSummary = async (stats: ColumnStat[], rowCount: number): Promise<string> => {
  const columnInfo = stats.map(s => ({
      name: s.name, type: s.type, missing: s.missingCount, unique: s.uniqueCount
  }));

  const prompt = `
    请分析以下数据集的统计信息，并提供一个详细的自然语言摘要。
    数据集包含 ${rowCount} 行数据。
    列信息：
    ${JSON.stringify(columnInfo, null, 2)}

    请提供：
    1. 数据集的整体概况
    2. 数据质量评估（缺失值情况）
    3. 数据分布特点
    4. 可能的数据处理建议

    请使用中文回答，保持专业但易于理解的语言。
  `;

  if (config.geminiApiKey) {
    try {
      const ai = new GoogleGenerativeAI(config.geminiApiKey);
      const model = ai.getGenerativeModel({ model: GEMINI_MODEL });
      const result = await model.generateContent(prompt);
      return result.response.text() || "AI 分析暂时不可用。";
    } catch (error) {
      console.error("Gemini summary failed, trying DeepSeek:", error);
    }
  }

  if (config.deepseekApiKey) {
    try {
      return await callDeepSeek(prompt);
    } catch (error) {
      console.error("DeepSeek summary also failed:", error);
    }
  }

  return "AI 分析暂时不可用。";
};

export const getImputationRecommendations = async (stats: ColumnStat[]): Promise<Record<string, { method: string, reason: string }>> => {
  const columnsWithMissing = stats.filter(s => s.missingCount > 0);
  if (columnsWithMissing.length === 0) return {};

  const prompt = `
    我有一个包含缺失值的数据集。
    请分析每一列并推荐最佳的插补方法 ('mean', 'median', 'mode', 'drop', 'fill_zero')。
    对于每一列，提供具体的推荐理由。

    列信息：
    ${JSON.stringify(columnsWithMissing, null, 2)}

    请返回一个JSON对象，其中键是列名，值是一个包含'method'和'reason'的对象。
    例如：
    {
      "age": {
        "method": "mean",
        "reason": "年龄是数值型数据，且缺失值较少，使用均值插补合适"
      }
    }
  `;

  const parseResult = (text: string): Record<string, { method: string, reason: string }> => {
    try {
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (jsonMatch) return JSON.parse(jsonMatch[0]);
    } catch {}
    return {};
  };

  if (config.geminiApiKey) {
    try {
      const ai = new GoogleGenerativeAI(config.geminiApiKey);
      const model = ai.getGenerativeModel({ model: GEMINI_MODEL });
      const result = await model.generateContent(prompt);
      const text = result.response.text();
      const parsed = parseResult(text);
      if (Object.keys(parsed).length > 0) return parsed;
    } catch (error) {
      console.error("Gemini imputation failed, trying DeepSeek:", error);
    }
  }

  // Fallback to DeepSeek
  if (config.deepseekApiKey) {
    try {
      const text = await callDeepSeekJSON(prompt);
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        if (Object.keys(parsed).length > 0) return parsed;
      }
    } catch (error) {
      console.error("DeepSeek imputation also failed:", error);
    }
  }

  return {};
};

export const getBalancingRecommendation = async (
  targetColumn: string,
  distribution: Record<string, number>,
  hasNumericFeatures: boolean,
  hasCategoricalFeatures: boolean
): Promise<{ method: 'oversample' | 'undersample' | 'smote' | 'adasyn' | 'smote-nc' | 'borderline-smote' | 'none'; reason: string }> => {

  const prompt = `
    目标列: "${targetColumn}"
    类别分布: ${JSON.stringify(distribution)}
    包含数值特征: ${hasNumericFeatures}
    包含分类特征: ${hasCategoricalFeatures}

    请从列表中推荐最佳的平衡策略: 'none', 'oversample', 'undersample', 'smote', 'adasyn', 'smote-nc', 'borderline-smote'。
    请考虑以下因素：
    1. 类别分布的不平衡程度
    2. 特征类型（数值/分类）
    3. 计算效率
    4. 可能的过拟合风险

    请返回一个JSON对象，包含'method'和'reason'字段。
    例如：
    {
      "method": "smote",
      "reason": "数据包含数值特征，且类别不平衡，SMOTE能生成合成样本而不过拟合"
    }
  `;

  const parseResult = (text: string) => {
    try {
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (jsonMatch) return JSON.parse(jsonMatch[0]);
    } catch {}
    return null;
  };

  // Try Gemini first
  if (config.geminiApiKey) {
    try {
      const ai = new GoogleGenerativeAI(config.geminiApiKey);
      const model = ai.getGenerativeModel({ model: GEMINI_MODEL });
      const result = await model.generateContent(prompt);
      const text = result.response.text();
      const parsed = parseResult(text);
      if (parsed && parsed.method) return parsed;
    } catch (error) {
      console.error("Gemini balancing failed, trying DeepSeek:", error);
    }
  }

  // Fallback to DeepSeek
  if (config.deepseekApiKey) {
    try {
      const text = await callDeepSeekJSON(prompt);
      const parsed = parseResult(text);
      if (parsed && parsed.method) return parsed;
    } catch (error) {
      console.error("DeepSeek balancing also failed:", error);
    }
  }

  return { method: 'none', reason: '无法获取推荐' };
};

export const chatWithAgent = async (
    history: ChatMessage[],
    userMessage: string,
    contextStats: ColumnStat[]
): Promise<string> => {
  const contextSummary = contextStats.map(c =>
    `${c.name} (${c.type}): ${c.missingCount} 缺失, ${c.uniqueCount} 唯一值`
  ).join('\n');

  const systemPrompt = `
    你是一个名为 'DataGenie' 的专家级数据科学助手。
    你正在帮助用户清洗和处理一个数据集。
    请始终使用中文回答。

    数据集信息：
    ${contextSummary}

    请根据用户的问题，提供专业、准确的回答。
    如果你不确定，请如实告知。
    请保持回答简洁明了，不要使用过于技术性的术语。
  `;

  const chatPrompt = history.map(m => `${m.role}: ${m.content}`).join('\n') + `\nuser: ${userMessage}`;

  // Try Gemini first
  if (config.geminiApiKey) {
    try {
      const ai = new GoogleGenerativeAI(config.geminiApiKey);
      const model = ai.getGenerativeModel({ model: GEMINI_MODEL });
      const chat = model.startChat({
        history: [
          { role: 'user', parts: [{ text: systemPrompt }] },
          ...history.slice(0, -1).map(m => ({
            role: m.role === 'user' ? 'user' as const : 'model' as const,
            parts: [{ text: m.content }],
          })),
        ],
      });
      const result = await chat.sendMessage(userMessage);
      return result.response.text() || "抱歉，我无法回答这个问题。";
    } catch (error) {
      console.error("Gemini chat failed, trying DeepSeek:", error);
    }
  }

  // Fallback to DeepSeek
  if (config.deepseekApiKey) {
    try {
      return await callDeepSeek(chatPrompt, systemPrompt);
    } catch (error) {
      console.error("DeepSeek chat also failed:", error);
    }
  }

  return "抱歉，AI服务暂时不可用。";
};
