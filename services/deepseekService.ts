import { ColumnStat, ChatMessage } from '../types';

const API_KEY = import.meta.env.VITE_DEEPSEEK_API_KEY || import.meta.env.DEEPSEEK_API_KEY || process.env.DEEPSEEK_API_KEY || '';
const BASE_URL = 'https://api.deepseek.com/v1';
const MODEL = 'deepseek-chat';

async function callDeepSeek(prompt: string, systemPrompt?: string): Promise<string> {
  const messages: any[] = systemPrompt
    ? [{ role: 'system', content: systemPrompt }, { role: 'user', content: prompt }]
    : [{ role: 'user', content: prompt }];

  const response = await fetch(`${BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${API_KEY}`,
    },
    body: JSON.stringify({
      model: MODEL,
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

export const generateDatasetSummary = async (stats: ColumnStat[], rowCount: number): Promise<string> => {
  if (!API_KEY) return 'AI 分析暂时不可用。';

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

  try {
    return await callDeepSeek(prompt);
  } catch (error) {
    console.error('DeepSeek summary failed:', error);
    return 'AI 分析暂时不可用。';
  }
};

export const getImputationRecommendations = async (
  stats: ColumnStat[]
): Promise<Record<string, { method: string; reason: string }>> => {
  if (!API_KEY) return {};

  const columnsWithMissing = stats.filter(s => s.missingCount > 0);
  if (columnsWithMissing.length === 0) return {};

  const prompt = `
    我有一个包含缺失值的数据集。
    请分析每一列并推荐最佳的插补方法 ('mean', 'median', 'mode', 'drop', 'fill_zero')。

    关键要求：请提供选择该方法的具体、基于数据的理由（请使用中文回答）。

    包含缺失数据的列:
    ${JSON.stringify(columnsWithMissing.map(c => ({
      name: c.name, type: c.type, missing: c.missingCount, unique: c.uniqueCount, sampleValues: c.sampleValues,
    })))}

    请返回JSON数组，格式: [{"column": "列名", "method": "方法", "reason": "理由"}]
  `;

  try {
    const text = await callDeepSeek(prompt);
    const jsonMatch = text.match(/\[[\s\S]*\]/);
    if (!jsonMatch) return {};

    const list = JSON.parse(jsonMatch[0]) as Array<{ column: string; method: string; reason: string }>;
    const result: Record<string, { method: string; reason: string }> = {};
    list.forEach(item => {
      result[item.column] = { method: item.method, reason: item.reason };
    });
    return result;
  } catch (error) {
    console.error('DeepSeek imputation failed:', error);
    return {};
  }
};

export const chatWithAgent = async (
  history: ChatMessage[],
  userMessage: string,
  contextStats: ColumnStat[]
): Promise<string> => {
  if (!API_KEY) return '抱歉，AI服务暂时不可用。';

  const contextSummary = contextStats
    .map(c => `${c.name} (${c.type}): ${c.missingCount} 缺失, ${c.uniqueCount} 唯一值`)
    .join('\n');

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

  const chatPrompt =
    history.map(m => `${m.role}: ${m.text}`).join('\n') + `\nuser: ${userMessage}`;

  try {
    return await callDeepSeek(chatPrompt, systemPrompt);
  } catch (error) {
    console.error('DeepSeek chat failed:', error);
    return '抱歉，AI服务暂时不可用。';
  }
};
