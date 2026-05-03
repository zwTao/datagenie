import { GoogleGenAI, Type } from "@google/genai";
import { ColumnStat, ChatMessage } from "../types";
import * as deepseekService from "./deepseekService";

const MODEL_NAME = "gemini-2.5-flash";
const API_KEY = import.meta.env.VITE_GEMINI_API_KEY || import.meta.env.GEMINI_API_KEY || process.env.API_KEY || '';

function getGeminiClient(): GoogleGenAI | null {
  if (!API_KEY) return null;
  try {
    return new GoogleGenAI({ apiKey: API_KEY });
  } catch {
    return null;
  }
}

export const generateDatasetSummary = async (stats: ColumnStat[], rowCount: number): Promise<string> => {
  const columnInfo = stats.map(s => ({
    name: s.name, type: s.type, missing: s.missingCount, unique: s.uniqueCount,
  }));

  const prompt = `
    请分析以下数据集元数据，并提供一份简洁、专业的数据科学摘要（请使用中文回答）。
    行数: ${rowCount}
    列信息: ${JSON.stringify(columnInfo)}

    请描述:
    1. 数据的基本性质。
    2. 主要的数据质量问题（如缺失值情况）。
    3. 有趣的数据分布或潜在的目标变量建议。
  `;

  // Try Gemini first
  const ai = getGeminiClient();
  if (ai) {
    try {
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: prompt,
      });
      return response.text || "无法生成摘要。";
    } catch (error) {
      console.error("Gemini summary failed, trying DeepSeek:", error);
    }
  }

  // Fallback to DeepSeek
  try {
    return await deepseekService.generateDatasetSummary(stats, rowCount);
  } catch (error) {
    console.error("DeepSeek summary also failed:", error);
  }

  return "AI 分析暂时不可用。";
};

export const getImputationRecommendations = async (
  stats: ColumnStat[]
): Promise<Record<string, { method: string; reason: string }>> => {
  const columnsWithMissing = stats.filter(s => s.missingCount > 0);
  if (columnsWithMissing.length === 0) return {};

  const prompt = `
    我有一个包含缺失值的数据集。
    请分析每一列并推荐最佳的插补方法 ('mean', 'median', 'mode', 'drop', 'fill_zero')。

    关键要求：请提供选择该方法的具体、基于数据的理由（请使用中文回答，例如："推荐使用中位数，因为数据分布偏斜"或"缺失比例超过50%，建议删除"）。

    包含缺失数据的列:
    ${JSON.stringify(columnsWithMissing.map(c => ({
      name: c.name, type: c.type, missing: c.missingCount, unique: c.uniqueCount, sampleValues: c.sampleValues,
    })))}
  `;

  // Try Gemini first
  const ai = getGeminiClient();
  if (ai) {
    try {
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                column: { type: Type.STRING },
                method: { type: Type.STRING, enum: ['mean', 'median', 'mode', 'drop', 'fill_zero', 'none'] },
                reason: { type: Type.STRING },
              },
              required: ['column', 'method', 'reason'],
            },
          },
        },
      });

      const text = response.text;
      if (text) {
        const list = JSON.parse(text) as Array<{ column: string; method: string; reason: string }>;
        const result: Record<string, { method: string; reason: string }> = {};
        list.forEach(item => {
          result[item.column] = { method: item.method, reason: item.reason };
        });
        return result;
      }
    } catch (error) {
      console.error("Gemini imputation failed, trying DeepSeek:", error);
    }
  }

  // Fallback to DeepSeek
  try {
    return await deepseekService.getImputationRecommendations(stats);
  } catch (error) {
    console.error("DeepSeek imputation also failed:", error);
  }

  return {};
};

export const getBalancingRecommendation = async (
  targetColumn: string,
  distribution: Record<string, number>,
  hasNumericFeatures: boolean,
  hasCategoricalFeatures: boolean
): Promise<{ method: string; reason: string }> => {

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

    请返回一个JSON对象，包含'method'和'reason'字段（使用中文）。
    例如：
    {"method": "smote", "reason": "数据包含数值特征，且类别不平衡，SMOTE能生成合成样本而不过拟合"}
  `;

  const ai = getGeminiClient();
  if (ai) {
    try {
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              method: { type: Type.STRING, enum: ['none', 'oversample', 'undersample', 'smote', 'adasyn', 'smote-nc', 'borderline-smote'] },
              reason: { type: Type.STRING },
            },
            required: ['method', 'reason'],
          },
        },
      });
      const text = response.text;
      if (text) {
        const parsed = JSON.parse(text);
        if (parsed && parsed.method) return parsed;
      }
    } catch (error) {
      console.error("Gemini balancing failed, trying DeepSeek:", error);
    }
  }

  // DeepSeek fallback
  try {
    const prompt2 = `
      目标列: "${targetColumn}"
      类别分布: ${JSON.stringify(distribution)}
      包含数值特征: ${hasNumericFeatures}
      包含分类特征: ${hasCategoricalFeatures}

      请从列表中推荐最佳的平衡策略: 'none', 'oversample', 'undersample', 'smote', 'adasyn', 'smote-nc', 'borderline-smote'。
      请返回JSON: {"method": "策略", "reason": "理由"}
    `;
    const text = await callDeepSeekFallback(prompt2, '你是一个数据科学助手。请始终返回有效的JSON。');
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);
      if (parsed && parsed.method) return parsed;
    }
  } catch (error) {
    console.error("DeepSeek balancing also failed:", error);
  }

  return { method: 'none', reason: '无法获取推荐' };
};

// Internal helper for DeepSeek calls within geminiService
async function callDeepSeekFallback(prompt: string, systemPrompt?: string): Promise<string> {
  const API_KEY = import.meta.env.VITE_DEEPSEEK_API_KEY || import.meta.env.DEEPSEEK_API_KEY || process.env.DEEPSEEK_API_KEY || '';
  if (!API_KEY) return '';
  const messages: any[] = systemPrompt
    ? [{ role: 'system', content: systemPrompt }, { role: 'user', content: prompt }]
    : [{ role: 'user', content: prompt }];
  const response = await fetch('https://api.deepseek.com/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${API_KEY}` },
    body: JSON.stringify({ model: 'deepseek-chat', messages, temperature: 0.1, max_tokens: 2048 }),
  });
  if (!response.ok) throw new Error(`DeepSeek API error: ${response.status}`);
  const data = await response.json();
  return data.choices?.[0]?.message?.content || '';
}

export const chatWithAgent = async (
  history: ChatMessage[],
  userMessage: string,
  contextStats: ColumnStat[]
): Promise<string> => {
  // Try Gemini first
  const ai = getGeminiClient();
  if (ai) {
    try {
      const contextSummary = contextStats
        .map(c => `${c.name} (${c.type}): ${c.missingCount} 缺失, ${c.uniqueCount} 唯一值`)
        .join('\n');

      const systemInstruction = `
        你是一个名为 'DataGenie' 的专家级数据科学助手。
        你正在帮助用户清洗和处理一个数据集。
        请始终使用中文回答。

        数据集信息：
        ${contextSummary}

        请根据用户的问题，提供专业、准确的回答。
        如果你不确定，请如实告知。
        请保持回答简洁明了，不要使用过于技术性的术语。
      `;

      const chat = ai.chats.create({
        model: MODEL_NAME,
        history: [
          { role: 'user', parts: [{ text: systemInstruction }] },
          ...history.map(m => ({
            role: m.role === 'user' ? 'user' as const : 'model' as const,
            parts: [{ text: m.text }],
          })),
        ],
      });
      const response = await chat.sendMessage({ message: userMessage });
      return response.text || "抱歉，我无法回答这个问题。";
    } catch (error) {
      console.error("Gemini chat failed, trying DeepSeek:", error);
    }
  }

  // Fallback to DeepSeek
  try {
    return await deepseekService.chatWithAgent(history, userMessage, contextStats);
  } catch (error) {
    console.error("DeepSeek chat also failed:", error);
  }

  return "抱歉，AI服务暂时不可用。";
};
