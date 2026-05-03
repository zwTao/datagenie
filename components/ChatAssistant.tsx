
import React, { useState, useRef, useEffect } from 'react';
import { MessageSquare, X, Send, User, Bot } from 'lucide-react';
import { ChatMessage, ColumnStat } from '../types';
import { chatWithAgent } from '../services/geminiService';
import { apiService } from '../services/apiService';

interface ChatAssistantProps {
  stats: ColumnStat[];
}

const ChatAssistant: React.FC<ChatAssistantProps> = ({ stats }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
      { role: 'model', text: '你好！我是 DataGenie 数据助手。请问有什么关于数据处理的问题可以帮您？', timestamp: Date.now() }
  ]);
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    if (isOpen) scrollToBottom();
  }, [messages, isOpen]);

  const handleSend = async () => {
      if (!input.trim()) return;
      
      const userMsg: ChatMessage = { role: 'user', text: input, timestamp: Date.now() };
      setMessages(prev => [...prev, userMsg]);
      setInput('');
      setIsTyping(true);

      try {
          // 转换消息格式以匹配API要求
          const formattedMessages = messages.map(msg => ({
              role: msg.role === 'user' ? 'user' : 'assistant',
              content: msg.text
          }));
          
          // 尝试使用API服务
          const result = await apiService.chatWithAgent(formattedMessages, input, stats);
          setMessages(prev => [...prev, { role: 'model', text: result.response, timestamp: Date.now() }]);
      } catch (e) {
          console.error('API chat failed, using local:', e);
          // 失败时使用本地服务作为备用
          try {
              const response = await chatWithAgent(messages, input, stats);
              setMessages(prev => [...prev, { role: 'model', text: response, timestamp: Date.now() }]);
          } catch (localError) {
              setMessages(prev => [...prev, { role: 'model', text: "抱歉，遇到了一些错误。", timestamp: Date.now() }]);
          }
      } finally {
          setIsTyping(false);
      }
  };

  return (
    <div className="fixed bottom-6 right-6 z-40 flex flex-col items-end pointer-events-none">
       {/* Chat Window */}
       {isOpen && (
           <div className="bg-white w-96 h-[500px] shadow-2xl rounded-2xl border border-slate-200 mb-4 flex flex-col pointer-events-auto animate-fade-in overflow-hidden">
               {/* Header */}
               <div className="bg-primary p-4 text-white flex justify-between items-center shadow-sm">
                   <div className="flex items-center gap-2">
                       <Bot size={20} />
                       <span className="font-bold">DataGenie 智能助手</span>
                   </div>
                   <button onClick={() => setIsOpen(false)} className="hover:bg-white/20 p-1 rounded">
                       <X size={18} />
                   </button>
               </div>
               
               {/* Messages */}
               <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-slate-50">
                   {messages.map((msg, idx) => (
                       <div key={idx} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                           <div className={`max-w-[80%] rounded-2xl p-3 text-sm ${
                               msg.role === 'user' ? 'bg-primary text-white rounded-br-none' : 'bg-white border border-slate-200 text-slate-700 rounded-bl-none shadow-sm'
                           }`}>
                               {msg.text}
                           </div>
                       </div>
                   ))}
                   {isTyping && (
                       <div className="flex justify-start">
                           <div className="bg-white border border-slate-200 px-4 py-3 rounded-2xl rounded-bl-none shadow-sm">
                               <div className="flex gap-1">
                                   <span className="w-2 h-2 bg-slate-400 rounded-full animate-bounce"></span>
                                   <span className="w-2 h-2 bg-slate-400 rounded-full animate-bounce delay-75"></span>
                                   <span className="w-2 h-2 bg-slate-400 rounded-full animate-bounce delay-150"></span>
                               </div>
                           </div>
                       </div>
                   )}
                   <div ref={messagesEndRef} />
               </div>

               {/* Input */}
               <div className="p-4 bg-white border-t border-slate-100">
                   <div className="flex gap-2">
                       <input 
                          type="text" 
                          value={input}
                          onChange={(e) => setInput(e.target.value)}
                          onKeyDown={(e) => e.key === 'Enter' && handleSend()}
                          placeholder="询问关于您的数据..."
                          className="flex-1 border border-slate-300 rounded-full px-4 py-2 text-sm focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
                       />
                       <button 
                          onClick={handleSend}
                          disabled={!input.trim() || isTyping}
                          className="bg-primary text-white p-2 rounded-full hover:bg-indigo-700 transition disabled:opacity-50"
                       >
                           <Send size={18} />
                       </button>
                   </div>
               </div>
           </div>
       )}

       {/* Toggle Button */}
       <button 
         onClick={() => setIsOpen(!isOpen)}
         className="bg-primary hover:bg-indigo-700 text-white p-4 rounded-full shadow-xl shadow-indigo-500/30 transition-transform hover:scale-110 pointer-events-auto flex items-center justify-center"
       >
          {isOpen ? <X size={24} /> : <MessageSquare size={24} />}
       </button>
    </div>
  );
};

export default ChatAssistant;
