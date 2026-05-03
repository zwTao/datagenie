
import React, { useState, useEffect } from 'react';
import { ColumnStat, ImputationStrategy } from '../types';
import { getImputationRecommendations } from '../services/geminiService';
import { apiService } from '../services/apiService';
import { Wand2, CheckCircle2, ArrowRight, Info, BarChart2, Trash2, Hash } from 'lucide-react';

interface ImputationProps {
  stats: ColumnStat[];
  onApply: (strategies: ImputationStrategy[]) => void;
  isProcessing: boolean;
}

const Imputation: React.FC<ImputationProps> = ({ stats, onApply, isProcessing }) => {
  const [strategies, setStrategies] = useState<ImputationStrategy[]>([]);
  const [recommendations, setRecommendations] = useState<Record<string, { method: string, reason: string }>>({});
  const [loadingRecs, setLoadingRecs] = useState(false);

  const columnsWithMissing = stats.filter(s => s.missingCount > 0);

  useEffect(() => {
    if (columnsWithMissing.length > 0) {
      const initialStrategies: ImputationStrategy[] = columnsWithMissing.map(col => ({
        column: col.name,
        method: 'none' 
      }));
      setStrategies(initialStrategies);
      
      // Fetch AI recommendations
      const fetchRecs = async () => {
          setLoadingRecs(true);
          try {
              // 尝试使用API服务
              const result = await apiService.getImputationRecommendations(stats);
              const recs = result.recommendations;
              setRecommendations(recs);
              
              // Auto-select recommended strategies
              setStrategies(prev => prev.map(s => ({
                  ...s,
                  method: (recs[s.column]?.method as any) || 'mean',
                  reason: recs[s.column]?.reason
              })));
          } catch (error) {
              console.error('API recommendations failed, using local:', error);
              // 失败时使用本地服务作为备用
              const recs = await getImputationRecommendations(stats);
              setRecommendations(recs);
              
              // Auto-select recommended strategies
              setStrategies(prev => prev.map(s => ({
                  ...s,
                  method: (recs[s.column]?.method as any) || 'mean',
                  reason: recs[s.column]?.reason
              })));
          } finally {
              setLoadingRecs(false);
          }
      };
      fetchRecs();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const updateStrategy = (colName: string, method: string) => {
    setStrategies(prev => prev.map(s => s.column === colName ? { ...s, method: method as any } : s));
  };

  const applyBulkStrategy = (type: 'statistical' | 'drop' | 'constant') => {
      setStrategies(prev => prev.map(s => {
          const colType = stats.find(c => c.name === s.column)?.type;
          let method = 'none';
          
          if (type === 'drop') method = 'drop';
          else if (type === 'constant') method = colType === 'number' ? 'fill_zero' : 'mode'; // "Mode" is safer than unknown string constant for now
          else if (type === 'statistical') {
              method = colType === 'number' ? 'mean' : 'mode';
          }

          return { ...s, method: method as any };
      }));
  };

  if (columnsWithMissing.length === 0) {
    return (
      <div className="text-center p-12 bg-green-50 rounded-xl border border-green-100">
        <CheckCircle2 className="mx-auto text-green-500 mb-4" size={48} />
        <h3 className="text-xl font-bold text-slate-800">数据已清洗！</h3>
        <p className="text-slate-600 mb-6">在数据集中未检测到缺失值。</p>
        <button onClick={() => onApply([])} className="bg-primary text-white px-6 py-2 rounded-lg hover:bg-indigo-700 transition">
          继续进行平衡
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto space-y-8">
       <div className="flex items-end justify-between">
           <div>
               <h2 className="text-2xl font-bold text-slate-800 mb-2">缺失值补全</h2>
               <p className="text-slate-500">
                   {columnsWithMissing.length} 列存在缺失数据。请选择填充或移除策略。
               </p>
           </div>
       </div>

       {/* Recommended Routine Strategies (Quick Actions) */}
       <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200">
           <h3 className="text-sm font-bold text-slate-500 uppercase tracking-wider mb-4 flex items-center gap-2">
               <Wand2 size={16}/> 推荐的全局策略
           </h3>
           <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
               <button 
                  onClick={() => applyBulkStrategy('statistical')}
                  className="flex flex-col items-start p-4 rounded-lg border border-indigo-100 bg-indigo-50/50 hover:bg-indigo-100 hover:border-indigo-300 transition text-left group"
               >
                   <div className="bg-indigo-100 text-indigo-600 p-2 rounded-md mb-2 group-hover:bg-indigo-200">
                       <BarChart2 size={20} />
                   </div>
                   <span className="font-bold text-indigo-900">方法 1: 统计填充</span>
                   <p className="text-xs text-indigo-700/70 mt-1">数值用均值，分类用众数。保持分布中心。</p>
               </button>

               <button 
                  onClick={() => applyBulkStrategy('drop')}
                  className="flex flex-col items-start p-4 rounded-lg border border-red-100 bg-red-50/50 hover:bg-red-100 hover:border-red-300 transition text-left group"
               >
                   <div className="bg-red-100 text-red-600 p-2 rounded-md mb-2 group-hover:bg-red-200">
                       <Trash2 size={20} />
                   </div>
                   <span className="font-bold text-red-900">方法 2: 删除行</span>
                   <p className="text-xs text-red-700/70 mt-1">丢弃任何包含缺失数据的行。适用于错误较少的大型数据集。</p>
               </button>

               <button 
                  onClick={() => applyBulkStrategy('constant')}
                  className="flex flex-col items-start p-4 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 hover:border-slate-300 transition text-left group"
               >
                   <div className="bg-slate-200 text-slate-600 p-2 rounded-md mb-2 group-hover:bg-slate-300">
                       <Hash size={20} />
                   </div>
                   <span className="font-bold text-slate-800">方法 3: 常数填充</span>
                   <p className="text-xs text-slate-500 mt-1">数值填 0，文本填 'Unknown'。中性方法。</p>
               </button>
           </div>
       </div>

       {/* Detailed Per-Column Table */}
       <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
         <div className="p-4 bg-slate-50 border-b border-slate-200 font-semibold text-slate-700 text-sm">
             详细配置
         </div>
         <table className="w-full text-left">
            <thead className="bg-white border-b border-slate-200">
                <tr>
                    <th className="p-4 font-semibold text-slate-600">列名</th>
                    <th className="p-4 font-semibold text-slate-600">缺失数</th>
                    <th className="p-4 font-semibold text-slate-600">数据类型</th>
                    <th className="p-4 font-semibold text-slate-600">策略</th>
                </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
                {columnsWithMissing.map(col => {
                    const currentStrat = strategies.find(s => s.column === col.name)?.method;
                    const aiRec = recommendations[col.name];

                    return (
                        <tr key={col.name} className="hover:bg-slate-50 transition-colors">
                            <td className="p-4 font-medium text-slate-800">{col.name}</td>
                            <td className="p-4 text-red-500 font-medium">{col.missingCount} ({((col.missingCount) * 100).toFixed(1)}%)</td>
                            <td className="p-4 text-slate-500 text-sm uppercase">{col.type === 'number' ? '数值' : '文本'}</td>
                            <td className="p-4">
                                <div className="flex flex-col gap-2">
                                    <div className="flex items-center gap-3">
                                        <select 
                                            value={currentStrat}
                                            onChange={(e) => updateStrategy(col.name, e.target.value)}
                                            className="border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary focus:outline-none w-48 shadow-sm"
                                        >
                                            <option value="none">选择策略...</option>
                                            <option value="drop">删除行</option>
                                            {col.type === 'number' && <option value="mean">填充均值</option>}
                                            {col.type === 'number' && <option value="median">填充中位数</option>}
                                            {col.type === 'number' && <option value="fill_zero">填充 0</option>}
                                            <option value="mode">填充众数</option>
                                        </select>
                                        
                                        {/* AI Badge */}
                                        {loadingRecs ? (
                                            <span className="text-xs text-slate-400 animate-pulse">AI 思考中...</span>
                                        ) : aiRec && (
                                            <div 
                                                className="flex items-center gap-2 text-xs bg-indigo-50 text-indigo-700 px-2 py-1 rounded border border-indigo-100 cursor-help"
                                                title={aiRec.reason}
                                            >
                                                <Wand2 size={12} />
                                                <span className="font-bold">{aiRec.method.toUpperCase()}</span>
                                            </div>
                                        )}
                                    </div>
                                    
                                    {/* Reasoning Text */}
                                    {aiRec && !loadingRecs && (
                                        <p className="text-xs text-slate-400 italic flex items-center gap-1">
                                            <Info size={10}/> {aiRec.reason}
                                        </p>
                                    )}
                                </div>
                            </td>
                        </tr>
                    );
                })}
            </tbody>
         </table>
       </div>

       <div className="mt-8 flex justify-end">
           <button 
             onClick={() => onApply(strategies)} 
             disabled={isProcessing}
             className="bg-primary hover:bg-indigo-700 text-white px-8 py-3 rounded-lg font-medium shadow-lg shadow-indigo-200 flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed transition-transform active:scale-95"
           >
             {isProcessing ? '处理中...' : '应用并继续'}
             {!isProcessing && <ArrowRight size={18} />}
           </button>
       </div>
    </div>
  );
};

export default Imputation;
