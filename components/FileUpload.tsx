import React, { useState } from 'react';
import { Upload, FileText, FileJson, AlertCircle } from 'lucide-react';
import { DataRow } from '../types';
import Papa from 'papaparse';

interface FileUploadProps {
  onDataLoaded: (data: DataRow[], fileName: string) => void;
}

const FileUpload: React.FC<FileUploadProps> = ({ onDataLoaded }) => {
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const processFile = (file: File) => {
    setLoading(true);
    setError(null);

    if (file.type === 'application/json' || file.name.endsWith('.json')) {
      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const json = JSON.parse(e.target?.result as string);
          if (Array.isArray(json) && json.length > 0) {
            onDataLoaded(json, file.name);
          } else {
            setError('JSON 必须是对象数组。');
          }
        } catch {
          setError('无效的 JSON 文件。');
        } finally {
          setLoading(false);
        }
      };
      reader.readAsText(file);
    } else if (file.type === 'text/csv' || file.name.endsWith('.csv')) {
      const allData: DataRow[] = [];
      Papa.parse(file, {
        header: true,
        skipEmptyLines: true,
        dynamicTyping: true,
        step: (results) => {
          allData.push(results.data as DataRow);
        },
        complete: () => {
          if (allData.length > 0) {
            onDataLoaded(allData, file.name);
          } else {
            setError('CSV 文件似乎为空或无效。');
          }
          setLoading(false);
        },
        error: (err) => {
          setError('解析 CSV 错误: ' + err.message);
          setLoading(false);
        },
      });
    } else {
      setError('请上传 .csv 或 .json 文件。');
      setLoading(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      processFile(e.dataTransfer.files[0]);
    }
  };

  return (
    <div className="max-w-2xl mx-auto mt-10">
      <div 
        className={`border-2 border-dashed rounded-xl p-12 text-center transition-all duration-300 cursor-pointer
            ${isDragging ? 'border-primary bg-indigo-50 scale-105' : 'border-slate-300 hover:border-primary hover:bg-slate-50'}
        `}
        onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        onClick={() => document.getElementById('fileInput')?.click()}
      >
        <div className="bg-indigo-100 w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-6 text-primary">
          <Upload size={40} />
        </div>
        <h3 className="text-xl font-bold text-slate-800 mb-2">上传数据集</h3>
        <p className="text-slate-500 mb-6">拖放或点击以浏览 CSV 或 JSON 文件。</p>
        <input 
            type="file" 
            id="fileInput" 
            className="hidden" 
            accept=".csv,.json"
            onChange={(e) => e.target.files?.[0] && processFile(e.target.files[0])}
        />
        <div className="flex justify-center gap-4 text-sm text-slate-400">
            <span className="flex items-center gap-1"><FileText size={14}/> CSV</span>
            <span className="flex items-center gap-1"><FileJson size={14}/> JSON</span>
        </div>
      </div>

      {loading && (
        <div className="mt-6 text-center text-primary animate-pulse">
            正在处理文件...
        </div>
      )}

      {error && (
        <div className="mt-6 bg-red-50 text-red-600 p-4 rounded-lg flex items-center gap-3">
          <AlertCircle size={20} />
          {error}
        </div>
      )}
    </div>
  );
};

export default FileUpload;
