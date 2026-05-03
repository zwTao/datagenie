
import React from 'react';
import { Loader2 } from 'lucide-react';

interface ProcessingModalProps {
    isOpen: boolean;
    title: string;
    subtitle?: string;
    progress?: number;
}

const ProcessingModal: React.FC<ProcessingModalProps> = ({ isOpen, title, subtitle, progress = 0 }) => {
    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm animate-fade-in">
            <div className="bg-white rounded-2xl p-8 max-w-md w-full shadow-2xl border border-slate-100 text-center">
                <div className="mx-auto w-16 h-16 bg-indigo-50 rounded-full flex items-center justify-center mb-6">
                    <Loader2 className="animate-spin text-primary" size={32} />
                </div>
                <h3 className="text-xl font-bold text-slate-800 mb-2">{title}</h3>
                <p className="text-slate-500 mb-6">{subtitle || "正在分析数据模式..."}</p>
                
                {/* Progress Bar Animation */}
                <div className="w-full h-4 bg-slate-100 rounded-full overflow-hidden relative">
                    <div 
                        className="h-full bg-gradient-to-r from-primary to-purple-500 transition-all duration-300 ease-out"
                        style={{ width: `${progress}%` }}
                    ></div>
                </div>
                <div className="flex justify-between mt-2 text-xs text-slate-400 font-medium">
                    <span>处理中...</span>
                    <span>{progress}%</span>
                </div>
                <p className="text-xs text-slate-400 mt-4">请勿关闭此窗口。</p>
            </div>
        </div>
    );
};

export default ProcessingModal;
