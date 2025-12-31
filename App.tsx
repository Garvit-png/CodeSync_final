import React, { useState, useEffect, useCallback, useRef } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { AppState, File as CodeFile, User, ChatMessage, SyncEvent, Theme, CursorUpdate, TerminalLogEntry, Snippet } from './types';
import { INITIAL_FILES, USER_COLORS, DEFAULT_SNIPPETS } from './constants';
import { Editor } from './components/Editor';
import { Preview } from './components/Preview';
import { Chat } from './components/Chat';
import { Terminal } from './components/Terminal';
import { SnippetModal } from './components/SnippetModal';

// --- Toast Component ---
interface ToastProps {
  message: string;
  type: 'success' | 'error' | 'info';
  onClose: () => void;
}

const Toast: React.FC<ToastProps> = ({ message, type, onClose }) => {
  useEffect(() => {
    const timer = setTimeout(onClose, 3000);
    return () => clearTimeout(timer);
  }, [onClose]);

  const bgColors = {
    success: 'bg-emerald-500',
    error: 'bg-red-500',
    info: 'bg-blue-500'
  };

  return (
    <div className={`fixed bottom-6 right-6 z-[60] flex items-center gap-3 px-4 py-3 rounded-lg shadow-lg text-white transform transition-all animate-in slide-in-from-bottom-5 fade-in duration-300 ${bgColors[type]}`}>
      {type === 'success' && <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>}
      {type === 'error' && <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>}
      {type === 'info' && <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>}
      <span className="font-medium text-sm">{message}</span>
    </div>
  );
};

// --- Icons ---
const FileIcon = ({ lang }: { lang: string }) => {
  const color = lang === 'html' ? 'text-orange-500' : lang === 'css' ? 'text-blue-500' : 'text-yellow-500';
  return (
    <svg className={`w-4 h-4 ${color} mr-2`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
    </svg>
  );
};

const generateRandomName = () => {
  const adjs = ['Happy', 'Fast', 'Smart', 'Cool', 'Bright', 'Rapid', 'Swift', 'Calm'];
  const animals = ['Tiger', 'Bear', 'Wolf', 'Fox', 'Eagle', 'Panda', 'Lion', 'Hawk'];
  return `${adjs[Math.floor(Math.random()*adjs.length)]} ${animals[Math.floor(Math.random()*animals.length)]}`;
};

const App: React.FC = () => {
  // --- State ---
  const [appState, setAppState] = useState<AppState>(AppState.LOBBY);
  const [files, setFiles] = useState<CodeFile[]>(INITIAL_FILES);
  const [activeFileId, setActiveFileId] = useState<string>(INITIAL_FILES[0].id);
  const [theme, setTheme] = useState<Theme>('dark');
  const [roomCode, setRoomCode] = useState('');
  const [userName, setUserName] = useState(generateRandomName());
  
  // Lobby Specific State
  const [lobbyTab, setLobbyTab] = useState<'new' | 'join'>('new');
  const [isJoining, setIsJoining] = useState(false);
  
  // Persistence & Notifications
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'unsaved'>('saved');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [toasts, setToasts] = useState<Array<{id: string, message: string, type: 'success' | 'error' | 'info'}>>([]);
  
  // GitHub Integration
  const [showGitHubModal, setShowGitHubModal] = useState(false);

  // Collaboration State
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [remoteCursors, setRemoteCursors] = useState<Record<string, CursorUpdate>>({});
  const [typingUsers, setTypingUsers] = useState<{id: string, name: string}[]>([]);
  const [terminalLogs, setTerminalLogs] = useState<TerminalLogEntry[]>([
    { id: 'init', type: 'info', text: 'CodeSync Terminal v1.0.0', timestamp: Date.now() }
  ]);
  const [isTerminalOpen, setIsTerminalOpen] = useState(true);
  
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [broadcastChannel, setBroadcastChannel] = useState<BroadcastChannel | null>(null);
  const [lastSync, setLastSync] = useState(Date.now());
  const [isSynced, setIsSynced] = useState(false); // Track if we have received initial data
  const [isConnected, setIsConnected] = useState(false);

  // Search & Navigation State
  const [sidebarTab, setSidebarTab] = useState<'explorer' | 'search' | 'snippets'>('explorer');
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [isCaseSensitive, setIsCaseSensitive] = useState(false);
  const [isRegex, setIsRegex] = useState(false);

  // Snippets
  const [snippets, setSnippets] = useState<Snippet[]>(() => {
    const saved = localStorage.getItem('codesync_snippets');
    return saved ? JSON.parse(saved) : DEFAULT_SNIPPETS;
  });
  const [showSnippetModal, setShowSnippetModal] = useState(false);
  const [editingSnippet, setEditingSnippet] = useState<Snippet | null>(null);

  // Modals
  const [isCreateFileModalOpen, setIsCreateFileModalOpen] = useState(false);
  const [newFileName, setNewFileName] = useState('');
  const [mobileTab, setMobileTab] = useState<'code' | 'preview'>('code');

  // --- Core Helpers ---
  const getActiveFile = () => files.find(f => f.id === activeFileId) || null;

  const showToast = (message: string, type: 'success' | 'error' | 'info' = 'info') => {
    const id = uuidv4();
    setToasts(prev => [...prev, { id, message, type }]);
  };

  const removeToast = (id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  };

  // --- Persistence Engine ---
  // Save to local storage whenever files change
  useEffect(() => {
    if (appState === AppState.EDITOR && roomCode) {
      setSaveStatus('saving');
      const timer = setTimeout(() => {
        localStorage.setItem(`codesync_${roomCode}`, JSON.stringify(files));
        setSaveStatus('saved');
      }, 500); // Debounced save
      return () => clearTimeout(timer);
    }
  }, [files, appState, roomCode]);

  useEffect(() => {
    localStorage.setItem('codesync_snippets', JSON.stringify(snippets));
  }, [snippets]);


  // --- Synchronization Engine (The Brain) ---
  
  // 1. Initialize Channel and User on Join
  useEffect(() => {
    if (appState === AppState.EDITOR && roomCode && currentUser) {
      console.log(`[Sync] Connecting to channel: codesync_${roomCode}`);
      const bc = new BroadcastChannel(`codesync_${roomCode}`);
      setBroadcastChannel(bc);
      setIsConnected(true);

      // Announce presence immediately
      bc.postMessage({
        type: 'USER_JOIN',
        payload: currentUser,
        senderId: currentUser.id
      } as SyncEvent);

      return () => {
        console.log(`[Sync] Disconnecting`);
        // Notify others we are leaving
        bc.postMessage({
            type: 'USER_LEAVE',
            payload: { userId: currentUser.id },
            senderId: currentUser.id
        } as SyncEvent);
        bc.close();
        setIsConnected(false);
      };
    }
  }, [appState, roomCode, currentUser?.id]); 

  // 2. Aggressive Sync Handshake (Retry Loop)
  // If we joined, we want data. We ask repeatedly until we get a FULL_SYNC.
  useEffect(() => {
    if (!broadcastChannel || isSynced || appState !== AppState.EDITOR || !currentUser) return;

    const interval = setInterval(() => {
        console.log('[Sync] Requesting Sync...');
        broadcastChannel.postMessage({
            type: 'REQUEST_SYNC',
            payload: null,
            senderId: currentUser.id
        } as SyncEvent);
    }, 1000); // Ask every second until synced

    return () => clearInterval(interval);
  }, [broadcastChannel, isSynced, appState, currentUser]);


  // 3. Handle Incoming Messages
  // We use a ref for current state to avoid closure staleness in the event listener
  const stateRef = useRef({ files, users, currentUser, typingUsers });
  useEffect(() => {
    stateRef.current = { files, users, currentUser, typingUsers };
  }, [files, users, currentUser, typingUsers]);

  const handleSyncEvent = useCallback((event: SyncEvent) => {
    const currentState = stateRef.current;
    
    // Ignore own messages to prevent feedback loops
    if (!currentState.currentUser || event.senderId === currentState.currentUser.id) return;

    // console.log('[Sync] Received:', event.type);

    switch (event.type) {
      case 'REQUEST_SYNC':
        // Someone joined and needs data. Send everything we have.
        if (broadcastChannel) {
            broadcastChannel.postMessage({
                type: 'FULL_SYNC',
                payload: {
                    files: currentState.files,
                    users: [...currentState.users, currentState.currentUser] 
                },
                senderId: currentState.currentUser.id
            } as SyncEvent);
        }
        break;

      case 'FULL_SYNC':
        // We received data! 
        if (event.payload.files && event.payload.files.length > 0) {
            setFiles(event.payload.files);
            setLastSync(Date.now());
            setIsSynced(true); // Stop asking for sync
        }
        if (event.payload.users) {
            // Merge users uniquely based on ID
            const allUsers = [...currentState.users, ...event.payload.users];
            // Remove duplicates
            const uniqueUsers = Array.from(new Map(allUsers.map(u => [u.id, u])).values());
            // Filter out self if present in incoming list (shouldn't happen often but safe to do)
            const others = uniqueUsers.filter(u => u.id !== currentState.currentUser?.id);
            setUsers(others);
        }
        break;

      case 'FILE_UPDATE':
        // Directly update the file content
        setFiles(prev => prev.map(f => f.id === event.payload.id ? { ...f, content: event.payload.content } : f));
        setLastSync(Date.now());
        break;

      case 'FILE_CREATE':
        setFiles(prev => {
            if (prev.find(f => f.id === event.payload.id)) return prev;
            return [...prev, event.payload];
        });
        showToast(`File ${event.payload.name} created`, 'info');
        break;

      case 'USER_JOIN':
        setUsers(prev => {
            if (prev.find(u => u.id === event.payload.id)) return prev;
            showToast(`${event.payload.name} joined`, 'success');
            return [...prev, event.payload];
        });
        // Also respond with FULL_SYNC so they get data immediately
        if (broadcastChannel && currentState.currentUser) {
             broadcastChannel.postMessage({
                type: 'FULL_SYNC',
                payload: {
                    files: currentState.files,
                    users: [...currentState.users, currentState.currentUser]
                },
                senderId: currentState.currentUser.id
            } as SyncEvent);
        }
        break;

      case 'USER_LEAVE':
        setUsers(prev => prev.filter(u => u.id !== event.payload.userId));
        setRemoteCursors(prev => {
            const next = { ...prev };
            delete next[event.payload.userId];
            return next;
        });
        setTypingUsers(prev => prev.filter(u => u.id !== event.payload.userId));
        showToast('A user left', 'info');
        break;

      case 'CHAT_MESSAGE':
        setMessages(prev => {
            if (prev.find(m => m.id === event.payload.id)) return prev;
            if (!isChatOpen) showToast(`Chat from ${event.payload.userName}`, 'info');
            return [...prev, event.payload];
        });
        break;

      case 'CURSOR_UPDATE':
        setRemoteCursors(prev => ({
            ...prev,
            [event.senderId]: event.payload
        }));
        break;

      case 'TYPING_START':
        setTypingUsers(prev => {
            if (prev.some(u => u.id === event.payload.userId)) return prev;
            return [...prev, { id: event.payload.userId, name: event.payload.userName }];
        });
        break;

      case 'TYPING_END':
        setTypingUsers(prev => prev.filter(u => u.id !== event.payload.userId));
        break;
        
      case 'TERMINAL_UPDATE':
        setTerminalLogs(prev => [...prev, ...event.payload]);
        break;
    }
  }, [broadcastChannel, isChatOpen]); // Minimal dependencies

  // Attach the listener
  useEffect(() => {
    if (!broadcastChannel) return;
    broadcastChannel.onmessage = (ev) => handleSyncEvent(ev.data);
  }, [broadcastChannel, handleSyncEvent]);


  // --- Actions ---

  const joinSession = (code: string, name: string) => {
    if (!code || !name) {
        showToast("Please enter both Name and Room Code", "error");
        return;
    }

    setIsJoining(true);

    // 1. Try to load local data immediately (Offline Support)
    const savedData = localStorage.getItem(`codesync_${code}`);
    let loadedFiles = INITIAL_FILES;
    
    if (savedData) {
        try {
            const parsed = JSON.parse(savedData);
            if (Array.isArray(parsed) && parsed.length > 0) {
                loadedFiles = parsed;
                // Assume we are synced if we loaded from storage (will be updated by network later)
                // Actually, let's keep isSynced false so we verify with network 
            }
        } catch (e) { console.error("Load failed", e); }
    }

    // Simulate "connection" delay for UX
    setTimeout(() => {
        setFiles(loadedFiles);
        setActiveFileId(loadedFiles[0].id);
        
        const user: User = {
          id: uuidv4(),
          name: name,
          color: USER_COLORS[Math.floor(Math.random() * USER_COLORS.length)]
        };
        
        setCurrentUser(user);
        // Note: We don't put ourselves in 'users' array, only others
        setUsers([]); 
        setRoomCode(code);
        setAppState(AppState.EDITOR);
        setIsJoining(false);
        showToast("Joined Session", "success");
    }, 1000);
  };

  const updateFileContent = (newContent: string) => {
    // 1. Update Local State
    setFiles(prev => prev.map(f => f.id === activeFileId ? { ...f, content: newContent } : f));
    setLastSync(Date.now());
    
    // 2. Broadcast Update
    if (currentUser && broadcastChannel) {
      broadcastChannel.postMessage({
        type: 'FILE_UPDATE',
        payload: { id: activeFileId, content: newContent },
        senderId: currentUser.id
      } as SyncEvent);
    }
  };

  // --- Handlers for Chat ---
  const sendMessage = (text: string) => {
    if (!currentUser) return;
    const msg: ChatMessage = {
        id: uuidv4(),
        userId: currentUser.id,
        userName: currentUser.name,
        text,
        timestamp: Date.now()
    };
    setMessages(prev => [...prev, msg]);
    
    if (broadcastChannel) {
        broadcastChannel.postMessage({
            type: 'CHAT_MESSAGE',
            payload: msg,
            senderId: currentUser.id
        } as SyncEvent);
    }
  };

  const handleTypingStart = () => {
      if (currentUser && broadcastChannel) {
          broadcastChannel.postMessage({
              type: 'TYPING_START',
              payload: { userId: currentUser.id, userName: currentUser.name },
              senderId: currentUser.id
          } as SyncEvent);
      }
  };

  const handleTypingEnd = () => {
      if (currentUser && broadcastChannel) {
          broadcastChannel.postMessage({
              type: 'TYPING_END',
              payload: { userId: currentUser.id, userName: currentUser.name },
              senderId: currentUser.id
          } as SyncEvent);
      }
  };

  // --- Handlers for Cursors ---
  const handleCursorChange = (update: Omit<CursorUpdate, 'userId' | 'userName' | 'userColor'>) => {
      if (currentUser && broadcastChannel) {
          broadcastChannel.postMessage({
              type: 'CURSOR_UPDATE',
              payload: { ...update, userId: currentUser.id, userName: currentUser.name, userColor: currentUser.color },
              senderId: currentUser.id
          } as SyncEvent);
      }
  };

  // --- Handlers for Files/Terminal ---
  const createNewFile = () => { setNewFileName(''); setIsCreateFileModalOpen(true); };
  
  const handleCreateFileSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFileName.trim()) return;
    const name = newFileName.trim();
    if (files.some(f => f.name === name)) { showToast("Name exists", 'error'); return; }
    
    const ext = name.split('.').pop();
    const lang = ext === 'css' ? 'css' : ext === 'html' ? 'html' : 'javascript';
    const newFile: CodeFile = { id: uuidv4(), name, language: lang, content: '' };
    
    setFiles(prev => [...prev, newFile]);
    setActiveFileId(newFile.id); // Switch to new file
    setIsCreateFileModalOpen(false);
    showToast(`Created ${name}`, 'success');
    
    if (broadcastChannel && currentUser) {
        broadcastChannel.postMessage({ type: 'FILE_CREATE', payload: newFile, senderId: currentUser.id } as SyncEvent);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
      if (!e.target.files?.length) return;
      const uploaded = Array.from(e.target.files);
      
      uploaded.forEach(file => {
          const reader = new FileReader();
          reader.onload = (ev) => {
              const content = ev.target?.result as string;
              const ext = file.name.split('.').pop();
              const lang: 'css' | 'html' | 'javascript' = ext === 'css' ? 'css' : ext === 'html' ? 'html' : 'javascript';
              const newFile: CodeFile = { id: uuidv4(), name: file.name, language: lang, content };
              
              setFiles(prev => {
                  if (prev.some(f => f.name === newFile.name)) return prev;
                  return [...prev, newFile];
              });
              
              if (broadcastChannel && currentUser) {
                  broadcastChannel.postMessage({ type: 'FILE_CREATE', payload: newFile, senderId: currentUser.id } as SyncEvent);
              }
          };
          reader.readAsText(file);
      });
      showToast(`Uploaded ${uploaded.length} files`, 'success');
      e.target.value = '';
  };

  const manualSave = () => {
      setSaveStatus('saving');
      localStorage.setItem(`codesync_${roomCode}`, JSON.stringify(files));
      setTimeout(() => {
          setSaveStatus('saved');
          showToast("Saved manually to local storage", "success");
      }, 500);
  };

  const leaveRoom = () => {
    if (confirm("Are you sure you want to leave?")) {
        setAppState(AppState.LOBBY);
        setFiles(INITIAL_FILES);
        setCurrentUser(null);
        setRoomCode('');
        setBroadcastChannel(null);
        setUsers([]);
        setIsSynced(false);
    }
  };

  // --- Render ---

  return (
    <div className={`min-h-screen font-sans transition-colors duration-500 ease-in-out ${theme === 'dark' ? 'bg-[#050505] text-white' : 'bg-gray-50 text-gray-900'}`}>
      
      {/* Toast Container */}
      {toasts.map(toast => (
          <Toast key={toast.id} message={toast.message} type={toast.type} onClose={() => removeToast(toast.id)} />
      ))}

      {/* Snippet Modal */}
      <SnippetModal 
        isOpen={showSnippetModal} 
        onClose={() => { setShowSnippetModal(false); setEditingSnippet(null); }}
        onSave={(s) => { 
            if (editingSnippet) setSnippets(prev => prev.map(p => p.id === editingSnippet.id ? {...s, id: editingSnippet.id} : p));
            else setSnippets(prev => [...prev, {...s, id: uuidv4()}]);
            setShowSnippetModal(false);
            setEditingSnippet(null);
        }}
        initialData={editingSnippet}
      />

       {/* Create File Modal */}
       {isCreateFileModalOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm bg-white dark:bg-[#1e1e1e] rounded-xl p-6 shadow-2xl border border-gray-700">
            <h3 className="font-bold text-lg mb-4">New File</h3>
            <form onSubmit={handleCreateFileSubmit}>
               <input autoFocus type="text" value={newFileName} onChange={e => setNewFileName(e.target.value)} className="w-full bg-gray-100 dark:bg-[#2d2d2d] rounded p-2 mb-4 outline-none" placeholder="script.js" />
               <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setIsCreateFileModalOpen(false)} className="px-4 py-2 text-gray-500">Cancel</button>
                  <button type="submit" className="px-4 py-2 bg-primary-600 text-white rounded">Create</button>
               </div>
            </form>
          </div>
        </div>
      )}

      {/* Loading Screen */}
      {isJoining && (
        <div className="fixed inset-0 z-[100] bg-[#050505] flex flex-col items-center justify-center">
            <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-primary-500 mb-4"></div>
            <h2 className="text-xl font-bold">Joining {roomCode}...</h2>
        </div>
      )}

      {appState === AppState.LOBBY ? (
         <div className="flex flex-col items-center justify-center min-h-screen px-4 text-center">
             <div className="mb-6 flex items-center gap-3">
                 <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-primary-600 to-pink-500 flex items-center justify-center text-white text-2xl font-bold shadow-lg">CS</div>
                 <h1 className="text-4xl font-bold tracking-tight">CodeSync</h1>
             </div>
             
             <div className="w-full max-w-md bg-[#0e0e11] border border-white/10 p-6 rounded-2xl shadow-2xl">
                 <div className="flex bg-black/20 rounded-lg p-1 mb-6">
                    <button onClick={() => setLobbyTab('new')} className={`flex-1 py-2 rounded-md font-bold transition-all ${lobbyTab === 'new' ? 'bg-[#1f1f23] text-white' : 'text-gray-500 hover:text-gray-300'}`}>New Room</button>
                    <button onClick={() => setLobbyTab('join')} className={`flex-1 py-2 rounded-md font-bold transition-all ${lobbyTab === 'join' ? 'bg-[#1f1f23] text-white' : 'text-gray-500 hover:text-gray-300'}`}>Join Room</button>
                 </div>
                 
                 <div className="space-y-4">
                    <div>
                        <label className="block text-left text-xs text-gray-500 font-bold uppercase mb-1 ml-1">Your Name</label>
                        <input type="text" value={userName} onChange={e => setUserName(e.target.value)} className="w-full bg-[#18181b] border border-white/10 rounded-xl p-3 outline-none focus:border-primary-500 transition-colors" placeholder="Enter name" />
                    </div>
                    
                    {lobbyTab === 'join' && (
                        <div className="animate-in slide-in-from-top-2 fade-in duration-200">
                             <label className="block text-left text-xs text-gray-500 font-bold uppercase mb-1 ml-1">Room Code</label>
                            <input type="text" value={roomCode} onChange={e => setRoomCode(e.target.value.toUpperCase())} className="w-full bg-[#18181b] border border-white/10 rounded-xl p-3 outline-none uppercase font-mono tracking-widest focus:border-primary-500 transition-colors" placeholder="XXXXXX" maxLength={6} />
                        </div>
                    )}
                    
                    <button onClick={() => {
                        if (lobbyTab === 'new') {
                             const code = Math.random().toString(36).substring(2, 8).toUpperCase();
                             joinSession(code, userName);
                        } else {
                            joinSession(roomCode, userName);
                        }
                    }} className="w-full bg-gradient-to-r from-primary-600 to-pink-600 hover:from-primary-500 hover:to-pink-500 py-3 rounded-xl font-bold text-white shadow-lg shadow-primary-500/20 transition-all transform active:scale-95">
                        {lobbyTab === 'new' ? 'Create & Enter' : 'Connect'}
                    </button>
                    
                     <button onClick={() => {
                         if(confirm("Clear all local storage data? This fixes sync issues but deletes saved files.")) {
                             localStorage.clear();
                             window.location.reload();
                         }
                     }} className="text-xs text-gray-600 hover:text-red-400 mt-4 underline">Reset Application Data</button>
                 </div>
             </div>
         </div>
      ) : (
        // --- EDITOR MODE ---
        <div className="h-screen flex flex-col overflow-hidden">
           {/* Header */}
           <header className="h-14 bg-[#0B0E14] border-b border-white/5 flex items-center justify-between px-4 z-20">
              <div className="flex items-center gap-4">
                  <div className="font-bold text-lg flex items-center gap-2">
                      <span className="text-transparent bg-clip-text bg-gradient-to-r from-primary-400 to-pink-400">CodeSync</span>
                  </div>
                  <div className="bg-white/5 px-2 py-1 rounded text-xs font-mono text-gray-400 flex items-center gap-2" title="Share this code">
                      {roomCode}
                      <span className={`w-2 h-2 rounded-full ${isConnected ? 'bg-green-500 shadow-[0_0_8px_#22c55e]' : 'bg-red-500'}`}></span>
                  </div>
                  <span className={`text-xs transition-colors ${saveStatus === 'saved' ? 'text-gray-600' : 'text-yellow-500'}`}>
                      {saveStatus === 'saved' ? 'Saved' : 'Saving...'}
                  </span>
              </div>
              
              <div className="flex items-center gap-3">
                  {/* Active Users List */}
                  <div className="flex -space-x-2 mr-4">
                      {users.map((u, i) => (
                          <div key={u.id} className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold border-2 border-[#0B0E14] text-white shadow-sm relative group cursor-help" style={{backgroundColor: u.color}}>
                              {u.name[0]}
                              <div className="absolute top-full mt-1 bg-black text-white text-[10px] px-2 py-1 rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap pointer-events-none">
                                  {u.name}
                              </div>
                          </div>
                      ))}
                      {/* Self */}
                      {currentUser && (
                           <div className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold border-2 border-[#0B0E14] text-white shadow-sm relative group cursor-help" style={{backgroundColor: currentUser.color}}>
                              {currentUser.name[0]}
                               <div className="absolute top-full mt-1 bg-black text-white text-[10px] px-2 py-1 rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap pointer-events-none">
                                  {currentUser.name} (You)
                              </div>
                          </div>
                      )}
                  </div>
                  
                  <button onClick={manualSave} className="text-xs bg-white/5 hover:bg-white/10 px-3 py-1.5 rounded border border-white/5 text-gray-300">Save</button>
                  <button onClick={() => setIsTerminalOpen(!isTerminalOpen)} className={`text-xs border border-white/10 px-3 py-1.5 rounded ${isTerminalOpen ? 'bg-white text-black' : 'text-gray-300'}`}>Terminal</button>
                  <button onClick={() => setIsChatOpen(!isChatOpen)} className={`relative p-2 hover:bg-white/5 rounded ${isChatOpen ? 'text-primary-400' : 'text-gray-400'}`}>
                      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" /></svg>
                      {messages.length > 0 && !isChatOpen && <div className="absolute top-1 right-1 w-2 h-2 bg-red-500 rounded-full border border-[#0B0E14]"></div>}
                  </button>
                  <button onClick={leaveRoom} className="text-xs bg-red-500/10 text-red-500 px-3 py-1.5 rounded hover:bg-red-500/20 border border-red-500/20">Leave</button>
              </div>
           </header>

           <div className="flex-1 flex overflow-hidden">
               {/* Sidebar */}
               <div className={`w-64 bg-[#0f131a] border-r border-white/5 flex flex-col transition-all ${isSidebarOpen ? '' : '-ml-64'}`}>
                   <div className="p-2 flex border-b border-white/5">
                       <button onClick={() => setSidebarTab('explorer')} className={`flex-1 text-xs py-1 rounded font-medium ${sidebarTab === 'explorer' ? 'bg-white/10 text-white' : 'text-gray-500 hover:text-gray-300'}`}>Files</button>
                       <button onClick={() => setSidebarTab('snippets')} className={`flex-1 text-xs py-1 rounded font-medium ${sidebarTab === 'snippets' ? 'bg-white/10 text-white' : 'text-gray-500 hover:text-gray-300'}`}>Snippets</button>
                   </div>
                   
                   {sidebarTab === 'explorer' && (
                       <div className="flex-1 overflow-y-auto">
                           <div className="p-3 flex justify-between items-center text-[10px] text-gray-500 font-bold uppercase tracking-wider">
                               <span>Project Files</span>
                               <button onClick={createNewFile} className="hover:text-white p-1 rounded hover:bg-white/10" title="New File">
                                   <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4"/></svg>
                               </button>
                           </div>
                           <div className="px-2 space-y-0.5">
                               {files.map(f => (
                                   <div key={f.id} onClick={() => setActiveFileId(f.id)} className={`px-3 py-2 text-sm cursor-pointer flex items-center rounded-md transition-colors ${activeFileId === f.id ? 'bg-primary-500/10 text-primary-400 border-l-2 border-primary-500' : 'text-gray-400 hover:text-gray-200 hover:bg-white/5 border-l-2 border-transparent'}`}>
                                       <FileIcon lang={f.language} />
                                       {f.name}
                                   </div>
                               ))}
                           </div>
                           <div className="mt-6 px-4">
                               <input type="file" className="hidden" id="file-upload" onChange={handleFileUpload} multiple />
                               <label htmlFor="file-upload" className="block w-full text-center py-2 border border-dashed border-gray-700 rounded-lg text-xs text-gray-500 cursor-pointer hover:border-gray-500 hover:text-gray-300 transition-all">Upload File</label>
                           </div>
                       </div>
                   )}
                   
                    {sidebarTab === 'snippets' && (
                       <div className="flex-1 overflow-y-auto p-2">
                           <button onClick={() => { setEditingSnippet(null); setShowSnippetModal(true); }} className="w-full text-xs border border-dashed border-gray-600 p-2 text-gray-400 mb-2 rounded hover:border-gray-400">+ Add Snippet</button>
                           {snippets.map(s => (
                               <div key={s.id} onClick={() => { setEditingSnippet(s); setShowSnippetModal(true); }} className="p-2 bg-white/5 mb-1 rounded cursor-pointer hover:bg-white/10 border border-transparent hover:border-white/10">
                                   <div className="text-sm font-bold text-gray-300">{s.name}</div>
                                   <div className="text-[10px] text-gray-500 font-mono mt-1">{s.trigger}</div>
                               </div>
                           ))}
                       </div>
                   )}
               </div>

               {/* Editor Area */}
               <div className="flex-1 flex flex-col md:flex-row relative">
                   <div className={`flex-1 flex flex-col border-r border-white/5 ${mobileTab === 'code' ? 'flex' : 'hidden md:flex'}`}>
                       <div className="flex-1 relative bg-[#1e1e1e]">
                            <Editor 
                                activeFile={getActiveFile()}
                                onUpdate={updateFileContent}
                                onCursorChange={handleCursorChange}
                                remoteCursors={remoteCursors}
                                theme={theme}
                                currentUserId={currentUser?.id}
                                snippets={snippets}
                            />
                       </div>
                       <Terminal 
                            isOpen={isTerminalOpen}
                            onClose={() => setIsTerminalOpen(false)}
                            logs={terminalLogs}
                            onCommand={(cmd, logs) => {
                                setTerminalLogs(prev => [...prev, ...logs]);
                                if(broadcastChannel && currentUser) broadcastChannel.postMessage({ type: 'TERMINAL_UPDATE', payload: logs, senderId: currentUser.id } as SyncEvent);
                            }}
                            files={files}
                            userName={currentUser?.name || 'user'}
                       />
                   </div>
                   
                   <div className={`flex-1 bg-white ${mobileTab === 'preview' ? 'flex' : 'hidden md:flex'}`}>
                       <Preview files={files} refreshTrigger={lastSync} />
                   </div>
                   
                   {/* Mobile Tabs */}
                   <div className="absolute bottom-4 left-1/2 -translate-x-1/2 bg-black/80 backdrop-blur rounded-full p-1 flex md:hidden z-50 border border-white/10">
                       <button onClick={() => setMobileTab('code')} className={`px-4 py-2 rounded-full text-xs font-bold transition-all ${mobileTab === 'code' ? 'bg-primary-600 text-white' : 'text-gray-400'}`}>Code</button>
                       <button onClick={() => setMobileTab('preview')} className={`px-4 py-2 rounded-full text-xs font-bold transition-all ${mobileTab === 'preview' ? 'bg-primary-600 text-white' : 'text-gray-400'}`}>Preview</button>
                   </div>
               </div>
               
               {/* Chat */}
               <Chat 
                    isOpen={isChatOpen}
                    onClose={() => setIsChatOpen(false)}
                    messages={messages}
                    currentUserId={currentUser?.id || ''}
                    onSendMessage={sendMessage}
                    typingUsers={typingUsers}
                    onTypingStart={handleTypingStart}
                    onTypingEnd={handleTypingEnd}
               />
           </div>
        </div>
      )}
    </div>
  );
};

export default App;