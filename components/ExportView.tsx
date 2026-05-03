import React, { useEffect, useRef, useState } from 'react';
import { DataRow, AnalysisConfig, ProcessingStep } from '../types';
import { readSnapshot } from '../services/storageService';
import Papa from 'papaparse';
import { Download, CheckCircle, Activity, ArrowRight, RefreshCw } from 'lucide-react';

declare global {
    interface Window {
        Plotly: any;
    }
}

interface ExportViewProps {
  analysisConfig: AnalysisConfig;
}

const ExportView: React.FC<ExportViewProps> = ({ analysisConfig }) => {
  const [originalData, setOriginalData] = useState<DataRow[]>([]);
  const [processedData, setProcessedData] = useState<DataRow[]>([]);
  const [loading, setLoading] = useState(true);

  const originalPlotRef = useRef<HTMLDivElement>(null);
  const processedPlotRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      const [orig, proc] = await Promise.all([
        readSnapshot(ProcessingStep.ANALYSIS),
        readSnapshot(ProcessingStep.EXPORT),
      ]);
      setOriginalData(orig);
      setProcessedData(proc);
      setLoading(false);
    };
    load();
  }, []);

  const downloadCSV = () => {
    const csv = Papa.unparse(processedData);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'processed_data.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const downloadJSON = () => {
    const json = JSON.stringify(processedData, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'processed_data.json');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const renderPlot = (divRef: React.RefObject<HTMLDivElement>, data: DataRow[], title: string) => {
      if (!divRef.current || !window.Plotly || !analysisConfig.targetCol || analysisConfig.topFeatures.length < 3) return;

      const featureX = analysisConfig.topFeatures[0];
      const featureY = analysisConfig.topFeatures[1];
      const featureZ = analysisConfig.topFeatures[2];
      const targetCol = analysisConfig.targetCol;

      const MAX_POINTS = 2000;
      const sampled = [];
      const step = Math.max(1, Math.floor(data.length / MAX_POINTS));
      for (let i = 0; i < data.length; i += step) {
          sampled.push(data[i]);
          if (sampled.length >= MAX_POINTS) break;
      }

      const uniqueClasses = Array.from(new Set(sampled.map(d => String(d[targetCol]))));
      const colors = [
          '#4f46e5', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6',
          '#ec4899', '#06b6d4', '#84cc16', '#eab308', '#6366f1'
      ];
      const symbols = ['circle', 'square', 'diamond', 'cross', 'x', 'triangle-up'];

      const traces = uniqueClasses.map((cls, idx) => {
          const subset = sampled.filter(d => String(d[targetCol]) === cls);
          return {
              name: `${cls} (${subset.length})`,
              x: subset.map(d => d[featureX]),
              y: subset.map(d => d[featureY]),
              z: subset.map(d => d[featureZ]),
              mode: 'markers',
              type: 'scatter3d',
              marker: {
                  size: 3,
                  opacity: 0.7,
                  color: colors[idx % colors.length],
                  symbol: symbols[idx % symbols.length],
                  line: { width: 0 }
              },
              hovertemplate: `类别: ${cls}<br>数量: ${subset.length}<extra></extra>`
          };
      });

      const layout = {
          title: { text: title, font: { size: 14, color: '#475569' } },
          margin: { l: 0, r: 0, b: 0, t: 30 },
          scene: {
              xaxis: { title: featureX, titlefont: { size: 10 } },
              yaxis: { title: featureY, titlefont: { size: 10 } },
              zaxis: { title: featureZ, titlefont: { size: 10 } },
              aspectmode: 'cube'
          },
          legend: { x: 0, y: 1, bgcolor: 'rgba(255,255,255,0.5)', font: { size: 10 } },
          height: 350,
          paper_bgcolor: 'rgba(0,0,0,0)',
          plot_bgcolor: 'rgba(0,0,0,0)'
      };

      window.Plotly.newPlot(divRef.current, traces, layout, { displayModeBar: false });
  };

  useEffect(() => {
      if (loading) return;
      const timer = setTimeout(() => {
          renderPlot(originalPlotRef, originalData, '原始数据分布');
          renderPlot(processedPlotRef, processedData, '生成/平衡后分布');
      }, 100);
      return () => clearTimeout(timer);
  }, [originalData, processedData, analysisConfig, loading]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <RefreshCw size={32} className="text-primary animate-spin" />
        <span className="ml-3 text-slate-500 text-lg">加载数据中...</span>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto space-y-8 animate-fade-in">
       <div className="text-center space-y-4">
           <div className="inline-flex items-center justify-center w-20 h-20 bg-green-100 text-green-600 rounded-full shadow-inner">
               <CheckCircle size={40} />
           </div>
           <h2 className="text-3xl font-bold text-slate-800">处理完成！</h2>
           <p className="text-slate-600">您的数据已成功分析、补全和平衡。</p>
       </div>

       <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
           <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200 flex flex-col items-center justify-center">
               <h3 className="font-semibold text-slate-500 mb-2 uppercase text-xs tracking-wider">原始行数</h3>
               <div className="text-4xl font-bold text-slate-800">{originalData.length}</div>
           </div>

           <div className="flex items-center justify-center text-slate-300">
               <ArrowRight size={40} />
           </div>

           <div className="bg-white p-6 rounded-xl shadow-sm border border-primary/30 bg-indigo-50/50 flex flex-col items-center justify-center relative overflow-hidden">
               <div className="absolute top-0 right-0 bg-primary text-white text-xs px-2 py-1 rounded-bl-lg font-bold">最新</div>
               <h3 className="font-semibold text-primary mb-2 uppercase text-xs tracking-wider">处理后行数</h3>
               <div className="text-4xl font-bold text-primary">{processedData.length}</div>
               <div className="text-xs text-slate-500 mt-2">
                   {processedData.length > originalData.length ? `+${processedData.length - originalData.length} 生成` : `-${originalData.length - processedData.length} 移除`}
               </div>
           </div>
       </div>

       {analysisConfig.targetCol && analysisConfig.topFeatures.length >= 3 && (
           <div className="bg-white rounded-xl shadow-lg border border-slate-200 overflow-hidden">
               <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center gap-2">
                   <Activity size={18} className="text-primary" />
                   <h3 className="font-bold text-slate-700">分布对比</h3>
                   <span className="text-xs text-slate-400 ml-auto">基于分析阶段的前3个重要特征</span>
               </div>
               <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-100">
                   <div className="p-4 relative min-h-[350px]">
                       <div ref={originalPlotRef} className="w-full h-full"></div>
                       {(!originalData.length) && <div className="absolute inset-0 flex items-center justify-center text-slate-400">无数据</div>}
                   </div>
                   <div className="p-4 relative min-h-[350px] bg-indigo-50/20">
                       <div ref={processedPlotRef} className="w-full h-full"></div>
                       {(!processedData.length) && <div className="absolute inset-0 flex items-center justify-center text-slate-400">无数据</div>}
                   </div>
               </div>
           </div>
       )}

       <div className="bg-slate-800 p-8 rounded-xl shadow-xl text-center text-white relative overflow-hidden">
            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-blue-500 via-purple-500 to-pink-500"></div>
            <h3 className="text-xl font-bold mb-6">下载您的数据集</h3>
            <div className="flex flex-col sm:flex-row justify-center gap-4">
                <button onClick={downloadCSV} className="flex items-center justify-center gap-2 bg-white text-slate-900 px-8 py-3 rounded-lg hover:bg-slate-100 transition shadow-lg font-semibold">
                    <Download size={20} /> 下载 CSV
                </button>
                <button onClick={downloadJSON} className="flex items-center justify-center gap-2 bg-slate-700 border border-slate-600 text-white px-8 py-3 rounded-lg hover:bg-slate-600 transition shadow-sm font-medium">
                    <Download size={20} /> 下载 JSON
                </button>
            </div>
       </div>
    </div>
  );
};

export default ExportView;
