import React, { useState, useEffect, useRef } from 'react';
import { ChatMessage } from '../types';

interface ChatProps {
  messages: ChatMessage[];
  currentUserId: string;
  onSendMessage: (text: string) => void;
  isOpen: boolean;
  onClose: () => void;
  typingUsers: { id: string, name: string }[];
  onTypingStart: () => void;
  onTypingEnd: () => void;
}

export const Chat: React.FC<ChatProps> = ({ 
  messages, 
  currentUserId, 
  onSendMessage, 
  isOpen, 
  onClose,
  typingUsers,
  onTypingStart,
  onTypingEnd
}) => {
  const [inputText, setInputText] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const typingTimeoutRef = useRef<any>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isOpen, typingUsers]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (inputText.trim()) {
      onSendMessage(inputText);
      setInputText('');
      
      // Stop typing indicator immediately on send
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      setIsTyping(false);
      onTypingEnd();
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setInputText(e.target.value);

    if (!isTyping) {
        setIsTyping(true);
        onTypingStart();
    }

    if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
    }
    
    typingTimeoutRef.current = setTimeout(() => {
        setIsTyping(false);
        onTypingEnd();
    }, 2000); // 2 seconds debounce
  };

  if (!isOpen) return null;

  return (
    <div className="absolute top-0 right-0 bottom-0 w-full md:w-80 bg-white dark:bg-gray-850 shadow-2xl border-l border-gray-200 dark:border-gray-700 flex flex-col z-40 md:z-20 animate-in slide-in-from-right duration-200">
      <div className="flex items-center justify-between p-4 border-b border-gray-200 dark:border-gray-700 bg-white dark:bg-[#1e1e1e]">
        <h3 className="font-bold text-gray-700 dark:text-gray-200">Team Chat</h3>
        <button 
          onClick={onClose}
          className="text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 p-1"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
        </button>
      </div>

      <div className="flex-grow overflow-y-auto p-4 space-y-4 bg-gray-50 dark:bg-[#121212]">
        {messages.length === 0 && (
            <div className="text-center text-gray-400 text-sm mt-10 opacity-70">
                <p>No messages yet.</p>
                <p>Start the conversation!</p>
            </div>
        )}
        {messages.map((msg) => {
          const isMe = msg.userId === currentUserId;
          return (
            <div key={msg.id} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'} animate-in slide-in-from-bottom-2 duration-300`}>
              <span className="text-[10px] uppercase font-bold tracking-wider text-gray-400 mb-1">{msg.userName}</span>
              <div className={`px-4 py-2 rounded-xl max-w-[85%] text-sm break-words shadow-sm ${
                isMe 
                  ? 'bg-primary-600 text-white rounded-br-none' 
                  : 'bg-white dark:bg-gray-700 text-gray-800 dark:text-gray-200 rounded-bl-none border border-gray-200 dark:border-gray-600'
              }`}>
                {msg.text}
              </div>
            </div>
          );
        })}
        
        {/* Typing Indicator Bubble */}
        {typingUsers.length > 0 && (
            <div className="flex flex-col items-start animate-in fade-in duration-200">
                <div className="bg-gray-200 dark:bg-gray-800 rounded-xl rounded-bl-none px-4 py-2 flex items-center gap-1">
                    <span className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce [animation-delay:-0.3s]"></span>
                    <span className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce [animation-delay:-0.15s]"></span>
                    <span className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce"></span>
                </div>
                <span className="text-[10px] text-gray-400 mt-1 ml-1">
                    {typingUsers.map(u => u.name).join(', ')} {typingUsers.length === 1 ? 'is' : 'are'} typing...
                </span>
            </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      <form onSubmit={handleSubmit} className="p-4 border-t border-gray-200 dark:border-gray-700 bg-white dark:bg-[#1e1e1e]">
        <div className="flex gap-2">
          <input
            type="text"
            value={inputText}
            onChange={handleInputChange}
            placeholder="Type a message..."
            className="flex-grow px-3 py-2 bg-gray-100 dark:bg-gray-900 border border-transparent focus:border-primary-500 rounded-md outline-none text-sm text-gray-800 dark:text-gray-200 transition-all"
          />
          <button 
            type="submit"
            className="px-3 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-md transition-colors shadow-md active:scale-95"
          >
            <svg className="w-5 h-5 transform rotate-90" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" /></svg>
          </button>
        </div>
      </form>
    </div>
  );
};