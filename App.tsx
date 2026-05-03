import React, { useState, useEffect } from 'react';
import FileUpload from './components/FileUpload';
import Analysis from './components/Analysis';
import Imputation from './components/Imputation';
import Balancing from './components/Balancing';
import ExportView from './components/ExportView';
import ChatAssistant from './components/ChatAssistant';
import ProcessingModal from './components/ProcessingModal';
import { DataRow, ProcessingStep, AnalysisConfig } from './types';
import { calculateStatistics } from './services/dataUtils';
import { apiService } from './services/apiService';
import { writeSnapshot, readSnapshot, saveSession, loadSession } from './services/storageService';
import { Database, BarChart, Eraser, Scale, Download, ChevronRight, ArrowLeft, RefreshCw } from 'lucide-react';

const App: React.FC = () => {
  const [step, setStep] = useState<ProcessingStep>(ProcessingStep.UPLOAD);
  const [fileName, setFileName] = useState<string>('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingTitle, setProcessingTitle] = useState('');
  const [progress, setProgress] = useState(0);

  const [availableSteps, setAvailableSteps] = useState<ProcessingStep[]>([]);
  const [analysisConfig, setAnalysisConfig] = useState<AnalysisConfig>({ targetCol: '', topFeatures: [] });

  const [currentData, setCurrentData] = useState<DataRow[]>([]);
  const [currentStats, setCurrentStats] = useState<ReturnType<typeof calculateStatistics>>([]);
  const [isLoadingData, setIsLoadingData] = useState(false);

  useEffect(() => {
    const restore = async () => {
      const session = await loadSession();
      if (session && session.availableSteps.length > 0) {
        setFileName(session.fileName);
        setAvailableSteps(session.availableSteps);
        setAnalysisConfig(session.analysisConfig);
        setStep(session.currentStep);
      }
    };
    restore();
  }, []);

  useEffect(() => {
    if (step === ProcessingStep.UPLOAD) {
      setCurrentData([]);
      setCurrentStats([]);
      return;
    }

    let cancelled = false;
    const load = async () => {
      setIsLoadingData(true);
      const data = await readSnapshot(step);
      if (!cancelled) {
        setCurrentData(data);
        setCurrentStats(calculateStatistics(data));
        setIsLoadingData(false);
      }
    };
    load();

    return () => { cancelled = true; };
  }, [step]);

  const handleDataLoaded = async (loadedData: DataRow[], name: string) => {
    setFileName(name);
    setIsProcessing(true);
    setProcessingTitle('正在存储数据...');

    const cols = Object.keys(loadedData[0] || {});
    await writeSnapshot(ProcessingStep.ANALYSIS, loadedData, (p) => setProgress(p));
    await writeSnapshot(ProcessingStep.IMPUTATION, loadedData, (p) => setProgress(p));

    const initialSteps = [ProcessingStep.ANALYSIS, ProcessingStep.IMPUTATION];
    setAvailableSteps(initialSteps);

    await saveSession({
      fileName: name,
      currentStep: ProcessingStep.ANALYSIS,
      availableSteps: initialSteps,
      analysisConfig: { targetCol: '', topFeatures: [] },
      timestamp: Date.now(),
      rowCount: loadedData.length,
      columns: cols,
    });

    setIsProcessing(false);
    setProgress(0);
    setStep(ProcessingStep.ANALYSIS);
  };

  const handleImputationApply = async (strategies: any[]) => {
    setIsProcessing(true);
    setProcessingTitle('正在填充缺失值');
    setProgress(0);

    try {
      await new Promise(r => setTimeout(r, 100));
      for (let i = 0; i <= 100; i += 10) {
        setProgress(i);
        await new Promise(r => setTimeout(r, 100));
      }

      const result = await apiService.impute(currentData, strategies);
      await writeSnapshot(ProcessingStep.BALANCING, result.data);

      const nextSteps = availableSteps.includes(ProcessingStep.BALANCING) ? availableSteps : [...availableSteps, ProcessingStep.BALANCING];
      setAvailableSteps(nextSteps);

      await saveSession({
        fileName,
        currentStep: ProcessingStep.BALANCING,
        availableSteps: nextSteps,
        analysisConfig,
        timestamp: Date.now(),
        rowCount: result.data.length,
        columns: Object.keys(result.data[0] || {}),
      });

      setStep(ProcessingStep.BALANCING);
    } catch (e) {
      console.error(e);
      try {
        const { applyImputation } = await import('./services/dataUtils');
        const newData = await applyImputation(currentData, strategies, currentStats, (p) => setProgress(p));
        await writeSnapshot(ProcessingStep.BALANCING, newData);

        const nextSteps = availableSteps.includes(ProcessingStep.BALANCING) ? availableSteps : [...availableSteps, ProcessingStep.BALANCING];
        setAvailableSteps(nextSteps);

        await saveSession({
          fileName,
          currentStep: ProcessingStep.BALANCING,
          availableSteps: nextSteps,
          analysisConfig,
          timestamp: Date.now(),
          rowCount: newData.length,
          columns: Object.keys(newData[0] || {}),
        });

        setStep(ProcessingStep.BALANCING);
      } catch (localError) {
        console.error('Local imputation also failed:', localError);
      }
    } finally {
      setIsProcessing(false);
      setProgress(0);
    }
  };

  const handleBalancingApply = async (targetCol: string, method: 'oversample' | 'undersample' | 'smote' | 'adasyn' | 'smote-nc' | 'borderline-smote', targetClass: string) => {
    setIsProcessing(true);
    setProcessingTitle(`正在应用 ${method.toUpperCase()}...`);
    setProgress(0);

    try {
      await new Promise(r => setTimeout(r, 100));
      for (let i = 0; i <= 100; i += 10) {
        setProgress(i);
        await new Promise(r => setTimeout(r, 100));
      }

      const result = await apiService.balance(currentData, targetCol, method);
      await writeSnapshot(ProcessingStep.EXPORT, result.data);

      const nextSteps = availableSteps.includes(ProcessingStep.EXPORT) ? availableSteps : [...availableSteps, ProcessingStep.EXPORT];
      setAvailableSteps(nextSteps);

      await saveSession({
        fileName,
        currentStep: ProcessingStep.EXPORT,
        availableSteps: nextSteps,
        analysisConfig,
        timestamp: Date.now(),
        rowCount: result.data.length,
        columns: Object.keys(result.data[0] || {}),
      });

      setStep(ProcessingStep.EXPORT);
    } catch (e) {
      console.error(e);
      try {
        const { applyBalancing } = await import('./services/dataUtils');
        const newData = await applyBalancing(currentData, targetCol, method, targetClass, (p) => setProgress(p));
        await writeSnapshot(ProcessingStep.EXPORT, newData);

        const nextSteps = availableSteps.includes(ProcessingStep.EXPORT) ? availableSteps : [...availableSteps, ProcessingStep.EXPORT];
        setAvailableSteps(nextSteps);

        await saveSession({
          fileName,
          currentStep: ProcessingStep.EXPORT,
          availableSteps: nextSteps,
          analysisConfig,
          timestamp: Date.now(),
          rowCount: newData.length,
          columns: Object.keys(newData[0] || {}),
        });

        setStep(ProcessingStep.EXPORT);
      } catch (localError) {
        console.error('Local balancing also failed:', localError);
      }
    } finally {
      setIsProcessing(false);
      setProgress(0);
    }
  };

  const handleSkipBalancing = async () => {
    setIsProcessing(true);
    setProcessingTitle('保存数据...');
    await writeSnapshot(ProcessingStep.EXPORT, currentData, (p) => setProgress(p));

    const nextSteps = availableSteps.includes(ProcessingStep.EXPORT) ? availableSteps : [...availableSteps, ProcessingStep.EXPORT];
    setAvailableSteps(nextSteps);

    await saveSession({
      fileName,
      currentStep: ProcessingStep.EXPORT,
      availableSteps: nextSteps,
      analysisConfig,
      timestamp: Date.now(),
      rowCount: currentData.length,
      columns: Object.keys(currentData[0] || {}),
    });

    setIsProcessing(false);
    setProgress(0);
    setStep(ProcessingStep.EXPORT);
  };

  const goToStep = (targetStep: ProcessingStep) => {
    const stepOrder = [ProcessingStep.UPLOAD, ProcessingStep.ANALYSIS, ProcessingStep.IMPUTATION, ProcessingStep.BALANCING, ProcessingStep.EXPORT];
    const currentIndex = stepOrder.indexOf(step);
    const targetIndex = stepOrder.indexOf(targetStep);

    if (targetIndex < currentIndex || availableSteps.includes(targetStep)) {
      setStep(targetStep);
    }
  };

  const handleBack = () => {
    const stepOrder = [ProcessingStep.UPLOAD, ProcessingStep.ANALYSIS, ProcessingStep.IMPUTATION, ProcessingStep.BALANCING, ProcessingStep.EXPORT];
    const currentIndex = stepOrder.indexOf(step);
    if (currentIndex > 0) {
      setStep(stepOrder[currentIndex - 1]);
    }
  };

  const steps = [
    { id: ProcessingStep.UPLOAD, icon: Database, label: '上传' },
    { id: ProcessingStep.ANALYSIS, icon: BarChart, label: '分析' },
    { id: ProcessingStep.IMPUTATION, icon: Eraser, label: '补全' },
    { id: ProcessingStep.BALANCING, icon: Scale, label: '平衡' },
    { id: ProcessingStep.EXPORT, icon: Download, label: '导出' },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 font-sans relative">

      <ChatAssistant stats={currentStats} />

      <ProcessingModal isOpen={isProcessing} title={processingTitle} progress={progress} />

      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="bg-primary p-2 rounded-lg text-white">
              <Database size={20} />
            </div>
            <h1 className="text-xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-primary to-indigo-600">
              DataGenie
            </h1>
          </div>

          <div className="flex items-center gap-4">
            {step !== ProcessingStep.UPLOAD && (
              <button
                onClick={handleBack}
                className="flex items-center gap-1 text-sm text-slate-500 hover:text-primary transition"
              >
                <ArrowLeft size={16} /> 返回
              </button>
            )}
            {fileName && (
              <div className="text-sm text-slate-500 bg-slate-100 px-3 py-1 rounded-full border border-slate-200">
                文件: <span className="font-medium text-slate-700">{fileName}</span>
              </div>
            )}
          </div>
        </div>
      </header>

      {step !== ProcessingStep.UPLOAD && (
        <div className="bg-white border-b border-slate-200 shadow-sm">
          <div className="max-w-5xl mx-auto px-4 py-4">
            <div className="flex justify-between items-center relative">
              <div className="absolute left-0 top-1/2 w-full h-0.5 bg-slate-200 -z-10" />

              {steps.map((s) => {
                const isActive = s.id === step;
                const isCompleted = steps.findIndex(x => x.id === step) > steps.findIndex(x => x.id === s.id);
                const canClick = isCompleted || isActive || availableSteps.includes(s.id);

                return (
                  <div
                    key={s.id}
                    onClick={() => canClick && goToStep(s.id)}
                    className={`flex flex-col items-center gap-2 bg-white px-2 ${canClick ? 'cursor-pointer group' : 'cursor-not-allowed opacity-70'}`}
                  >
                    <div className={`
                      w-10 h-10 rounded-full flex items-center justify-center transition-all duration-300 border-2
                      ${isActive ? 'border-primary bg-primary text-white shadow-lg scale-110' :
                        isCompleted ? 'border-primary bg-indigo-50 text-primary group-hover:bg-indigo-100' : 'border-slate-300 bg-white text-slate-300'}
                    `}>
                      <s.icon size={18} />
                    </div>
                    <span className={`text-xs font-medium ${isActive ? 'text-primary' : 'text-slate-500'}`}>
                      {s.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <main className="flex-grow max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 w-full">

        {step === ProcessingStep.UPLOAD && (
          <FileUpload onDataLoaded={handleDataLoaded} />
        )}

        {isLoadingData && step !== ProcessingStep.UPLOAD ? (
          <div className="flex items-center justify-center py-20">
            <RefreshCw size={32} className="text-primary animate-spin" />
            <span className="ml-3 text-slate-500 text-lg">加载数据中...</span>
          </div>
        ) : (
          <>
            {step === ProcessingStep.ANALYSIS && (
              <>
                <div className="flex justify-between items-center mb-6">
                  <h2 className="text-2xl font-bold text-slate-800">数据分析</h2>
                  <button
                    onClick={() => setStep(ProcessingStep.IMPUTATION)}
                    className="bg-primary hover:bg-indigo-700 text-white px-6 py-2 rounded-lg shadow transition flex items-center gap-2"
                  >
                    下一步: 缺失补全 <ChevronRight size={16} />
                  </button>
                </div>
                <Analysis
                  stats={currentStats}
                  data={currentData}
                  onAnalysisComplete={(target, features) => setAnalysisConfig({ targetCol: target, topFeatures: features })}
                />
              </>
            )}

            {step === ProcessingStep.IMPUTATION && (
              <Imputation
                stats={currentStats}
                onApply={handleImputationApply}
                isProcessing={isProcessing}
              />
            )}

            {step === ProcessingStep.BALANCING && (
              <Balancing
                stats={currentStats}
                data={currentData}
                onApply={handleBalancingApply}
                onSkip={handleSkipBalancing}
                isProcessing={isProcessing}
              />
            )}

            {step === ProcessingStep.EXPORT && (
              <ExportView analysisConfig={analysisConfig} />
            )}
          </>
        )}

      </main>

      <footer className="bg-white border-t border-slate-200 py-6 mt-auto">
        <div className="max-w-7xl mx-auto px-4 text-center text-slate-400 text-sm">
          基于推理大模型的智能数据清洗与处理系统
        </div>
      </footer>
    </div>
  );
};

export default App;
