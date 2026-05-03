
import React, { useState, useEffect } from 'react';
import { ColumnStat, DataRow } from '../types';
import { getBalancingRecommendation } from '../services/geminiService';
import { apiService } from '../services/apiService';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, Legend } from 'recharts';
import { Scale, Bot, Zap, AlertTriangle, Layers, BoxSelect } from 'lucide-react';

interface BalancingProps {
  stats: ColumnStat[];
  data: DataRow[];
  onApply: (targetCol: string, method: 'oversample' | 'undersample' | 'smote' | 'adasyn' | 'smote-nc' | 'borderline-smote', targetClass: string) => void;
  onSkip: () => void;
  isProcessing: boolean;
}

const COLORS = ['#4f46e5', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6'];

const Balancing: React.FC<BalancingProps> = ({ stats, data, onApply, onSkip, isProcessing }) => {
  const potentialTargets = stats.filter(s => s.uniqueCount < 20 && s.uniqueCount > 1);
  
  const [selectedTarget, setSelectedTarget] = useState<string>(potentialTargets[0]?.name || "");
  const [distribution, setDistribution] = useState<any[]>([]);
  const [rawDistribution, setRawDistribution] = useState<Record<string, number>>({});
  const [recommendation, setRecommendation] = useState<{method: string, reason: string} | null>(null);
  const [selectedMethod, setSelectedMethod] = useState<'oversample' | 'undersample' | 'smote' | 'adasyn' | 'smote-nc' | 'borderline-smote' | 'none'>('none');
  const [targetClass, setTargetClass] = useState<string>("");
  const [loadingRec, setLoadingRec] = useState(false);

  useEffect(() => {
    if (!selectedTarget) return;

    const counts: Record<string, number> = {};
    data.forEach(row => {
        const val = String(row[selectedTarget]);
        counts[val] = (counts[val] || 0) + 1;
    });
    
    setRawDistribution(counts);
    const chartData = Object.entries(counts).map(([name, value]) => ({ name, value }));
    setDistribution(chartData);
    
    const sorted = Object.entries(counts).sort((a,b) => a[1] - b[1]);
    if (sorted.length > 0) {
        setTargetClass(sorted[0][0]); // Default to minority
    }

    const fetchRec = async () => {
        setLoadingRec(true);
        const hasNumeric = stats.some(s => s.type === 'number' && s.name !== selectedTarget);
        const hasCategorical = stats.some(s => s.type !== 'number' && s.name !== selectedTarget);
        
        try {
            // 尝试使用API服务
            const rec = await apiService.getBalancingRecommendation(selectedTarget, counts, hasNumeric, hasCategorical);
            setRecommendation(rec);
            if (rec.method !== 'none') {
                setSelectedMethod(rec.method as any);
            }
        } catch (error) {
            console.error('API recommendation failed, using local:', error);
            // 失败时使用本地服务作为备用
            const rec = await getBalancingRecommendation(selectedTarget, counts, hasNumeric, hasCategorical);
            setRecommendation(rec);
            if (rec.method !== 'none') {
                setSelectedMethod(rec.method as any);
            }
        } finally {
            setLoadingRec(false);
        }
    };
    fetchRec();

  }, [selectedTarget, data, stats]);

  const handleApply = () => {
      if (selectedMethod === 'none') {
          onSkip();
      } else {
          onApply(selectedTarget, selectedMethod as any, targetClass);
      }
  };

  if (potentialTargets.length === 0) {
      return (
          <div className="text-center p-12">
              <p className="text-slate-500">未找到适合分类平衡的目标列。</p>
              <button onClick={onSkip} className="mt-4 text-primary font-medium">跳过此步骤</button>
          </div>
      );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 h-full">
        {/* Control Panel */}
        <div className="lg:col-span-1 space-y-6">
            <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200">
                <label className="block text-sm font-medium text-slate-700 mb-2">目标变量</label>
                <select 
                    value={selectedTarget} 
                    onChange={(e) => setSelectedTarget(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-primary focus:outline-none"
                >
                    {potentialTargets.map(c => <option key={c.name} value={c.name}>{c.name}</option>)}
                </select>
            </div>

            <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200 relative overflow-hidden">
                 <h3 className="font-bold text-slate-800 mb-4 flex items-center gap-2">
                     <Scale size={18} className="text-primary" /> 策略选择
                 </h3>
                 
                 {loadingRec ? (
                     <div className="text-sm text-slate-400 animate-pulse mb-4">AI 正在分析平衡性...</div>
                 ) : recommendation && (
                     <div className={`p-4 rounded-lg text-sm mb-6 ${recommendation.method === 'none' ? 'bg-green-50 border border-green-100' : 'bg-indigo-50 border border-indigo-100'}`}>
                        <div className="flex items-center gap-2 font-semibold mb-1 text-indigo-900">
                            <Bot size={16} /> AI 建议: {recommendation.method.toUpperCase()}
                        </div>
                        <p className="text-slate-700">{recommendation.reason}</p>
                     </div>
                 )}

                 <div className="space-y-3 max-h-[350px] overflow-y-auto custom-scrollbar pr-2">
                     <label className={`flex items-start p-3 rounded-lg border cursor-pointer transition ${selectedMethod === 'none' ? 'border-primary bg-indigo-50' : 'border-slate-200 hover:bg-slate-50'}`}>
                         <input type="radio" name="method" value="none" checked={selectedMethod === 'none'} onChange={() => setSelectedMethod('none')} className="mt-1 text-primary focus:ring-primary" />
                         <div className="ml-3">
                            <span className="block font-medium text-slate-700">不平衡</span>
                            <span className="text-xs text-slate-400">保持原始分布</span>
                         </div>
                     </label>
                     
                     <div className="text-xs font-bold text-slate-400 uppercase tracking-wider mt-4 mb-2 ml-1">高级方法</div>
                     
                     <label className={`flex items-start p-3 rounded-lg border cursor-pointer transition ${selectedMethod === 'smote' ? 'border-primary bg-indigo-50' : 'border-slate-200 hover:bg-slate-50'}`}>
                         <input type="radio" name="method" value="smote" checked={selectedMethod === 'smote'} onChange={() => setSelectedMethod('smote')} className="mt-1 text-primary focus:ring-primary" />
                         <div className="ml-3">
                            <span className="flex items-center gap-2 font-medium text-slate-700">SMOTE <Zap size={12} className="text-yellow-500 fill-yellow-500"/></span>
                            <span className="text-xs text-slate-400">合成少数类过采样技术</span>
                         </div>
                     </label>

                     <label className={`flex items-start p-3 rounded-lg border cursor-pointer transition ${selectedMethod === 'smote-nc' ? 'border-primary bg-indigo-50' : 'border-slate-200 hover:bg-slate-50'}`}>
                         <input type="radio" name="method" value="smote-nc" checked={selectedMethod === 'smote-nc'} onChange={() => setSelectedMethod('smote-nc')} className="mt-1 text-primary focus:ring-primary" />
                         <div className="ml-3">
                            <span className="flex items-center gap-2 font-medium text-slate-700">SMOTE-NC <Layers size={12} className="text-blue-500"/></span>
                            <span className="text-xs text-slate-400">适用于类别和数值混合数据</span>
                         </div>
                     </label>

                     <label className={`flex items-start p-3 rounded-lg border cursor-pointer transition ${selectedMethod === 'borderline-smote' ? 'border-primary bg-indigo-50' : 'border-slate-200 hover:bg-slate-50'}`}>
                         <input type="radio" name="method" value="borderline-smote" checked={selectedMethod === 'borderline-smote'} onChange={() => setSelectedMethod('borderline-smote')} className="mt-1 text-primary focus:ring-primary" />
                         <div className="ml-3">
                            <span className="flex items-center gap-2 font-medium text-slate-700">Borderline SMOTE <BoxSelect size={12} className="text-purple-500"/></span>
                            <span className="text-xs text-slate-400">关注决策边界附近的样本</span>
                         </div>
                     </label>

                     <label className={`flex items-start p-3 rounded-lg border cursor-pointer transition ${selectedMethod === 'adasyn' ? 'border-primary bg-indigo-50' : 'border-slate-200 hover:bg-slate-50'}`}>
                         <input type="radio" name="method" value="adasyn" checked={selectedMethod === 'adasyn'} onChange={() => setSelectedMethod('adasyn')} className="mt-1 text-primary focus:ring-primary" />
                         <div className="ml-3">
                            <span className="flex items-center gap-2 font-medium text-slate-700">ADASYN <Zap size={12} className="text-yellow-500 fill-yellow-500"/></span>
                            <span className="text-xs text-slate-400">自适应合成采样（关注难学习样本）</span>
                         </div>
                     </label>

                     <div className="text-xs font-bold text-slate-400 uppercase tracking-wider mt-4 mb-2 ml-1">基础方法</div>
                     <label className={`flex items-start p-3 rounded-lg border cursor-pointer transition ${selectedMethod === 'oversample' ? 'border-primary bg-indigo-50' : 'border-slate-200 hover:bg-slate-50'}`}>
                         <input type="radio" name="method" value="oversample" checked={selectedMethod === 'oversample'} onChange={() => setSelectedMethod('oversample')} className="mt-1 text-primary focus:ring-primary" />
                         <div className="ml-3">
                            <span className="block font-medium text-slate-700">随机过采样</span>
                            <span className="text-xs text-slate-400">复制少数类行</span>
                         </div>
                     </label>
                     <label className={`flex items-start p-3 rounded-lg border cursor-pointer transition ${selectedMethod === 'undersample' ? 'border-primary bg-indigo-50' : 'border-slate-200 hover:bg-slate-50'}`}>
                         <input type="radio" name="method" value="undersample" checked={selectedMethod === 'undersample'} onChange={() => setSelectedMethod('undersample')} className="mt-1 text-primary focus:ring-primary" />
                         <div className="ml-3">
                            <span className="block font-medium text-slate-700">随机欠采样</span>
                            <span className="text-xs text-slate-400">移除多数类行</span>
                         </div>
                     </label>
                 </div>

                 {selectedMethod !== 'none' && (
                     <div className="mt-4 p-3 bg-slate-50 rounded-lg">
                         <label className="block text-xs font-medium text-slate-500 mb-1">目标类别 (需要增加的少数类)</label>
                         <select 
                            value={targetClass}
                            onChange={(e) => setTargetClass(e.target.value)}
                            className="w-full border border-slate-300 rounded-lg px-2 py-1 text-sm"
                         >
                             {Object.keys(rawDistribution).map(k => <option key={k} value={k}>{k}</option>)}
                         </select>
                     </div>
                 )}

                 <button 
                    onClick={handleApply}
                    disabled={isProcessing}
                    className="w-full mt-6 bg-primary text-white py-3 rounded-lg hover:bg-indigo-700 transition disabled:opacity-50 shadow-lg shadow-indigo-200"
                 >
                     {isProcessing ? '正在生成数据...' : '应用策略'}
                 </button>
            </div>
        </div>

        {/* Visualization */}
        <div className="lg:col-span-2 bg-white p-6 rounded-xl shadow-sm border border-slate-200 flex flex-col items-center justify-center min-h-[400px]">
            <h3 className="text-lg font-semibold text-slate-800 mb-2">类别分布: <span className="text-primary">{selectedTarget}</span></h3>
            <div className="w-full h-[350px]">
                <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                        <Pie
                            data={distribution}
                            cx="50%"
                            cy="50%"
                            labelLine={false}
                            label={({ name, percent }) => `${name}: ${(percent * 100).toFixed(0)}%`}
                            outerRadius={120}
                            fill="#8884d8"
                            dataKey="value"
                        >
                            {distribution.map((entry, index) => (
                                <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                            ))}
                        </Pie>
                        <Tooltip />
                        <Legend />
                    </PieChart>
                </ResponsiveContainer>
            </div>
            <div className="mt-4 grid grid-cols-2 md:grid-cols-4 gap-4 w-full">
                {Object.entries(rawDistribution).map(([key, val]) => (
                    <div key={key} className="text-center p-3 bg-slate-50 rounded-lg border border-slate-100">
                        <div className="text-xs text-slate-500 uppercase tracking-wide mb-1">{key}</div>
                        <div className="text-xl font-bold text-slate-700">{val}</div>
                    </div>
                ))}
            </div>
        </div>
    </div>
  );
};

export default Balancing;
