import React, { useState, useRef, useEffect } from 'react';
import axios from 'axios';

const API = 'http://localhost:5000/api';

const SUGGESTIONS = [
  'What is the current network health status?',
  'Which cells have the highest congestion?',
  'Show me the worst performing 5G cells.',
  'What is the average throughput for 4G cells?',
  'Explain the alert flags in the system.',
];

export default function Chatbot() {
  const [messages, setMessages] = useState([
    { role: 'bot', text: 'Hello! I\'m your P2M network analytics assistant.\n\nAsk me anything about network performance, cell KPIs, congestion, alerts, or 4G/5G comparisons.' }
  ]);
  const [input,   setInput]   = useState('');
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const send = async (text) => {
    const msg = text.trim();
    if (!msg || loading) return;
    setInput('');
    setMessages(m => [...m, { role: 'user', text: msg }]);
    setLoading(true);
    try {
      const r = await axios.post(`${API}/chat`, { message: msg });
      setMessages(m => [...m, { role: 'bot', text: r.data.response || r.data.reply || 'No response from chatbot.' }]);
    } catch {
      setMessages(m => [...m, { role: 'bot', text: 'Chat service unavailable. Make sure the Python chatbot is running on port 5001.' }]);
    } finally {
      setLoading(false);
    }
  };

  const onKey = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(input); }
  };

  return (
    <div className="chat-window">
      {/* Suggestions */}
      <div style={{ padding: '0.875rem 1.5rem', borderBottom: '1px solid var(--border)', display: 'flex', gap: '0.5rem', flexWrap: 'wrap', background: 'var(--bg-nav)' }}>
        {SUGGESTIONS.map(s => (
          <button
            key={s}
            className="btn btn-ghost btn-sm"
            style={{ fontSize: '0.72rem' }}
            onClick={() => send(s)}
          >
            {s.length > 40 ? s.slice(0, 38) + '…' : s}
          </button>
        ))}
      </div>

      {/* Messages */}
      <div className="chat-messages">
        {messages.map((m, i) => (
          <div key={i} className={`chat-bubble ${m.role}`}>
            {m.text}
          </div>
        ))}
        {loading && (
          <div className="chat-bubble bot" style={{ color: 'var(--t2)', fontStyle: 'italic' }}>
            <span style={{ animation: 'pulse 1s infinite', display: 'inline-block' }}>Thinking…</span>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div className="chat-input-row">
        <input
          className="input chat-input"
          placeholder="Ask about network performance, cells, alerts…"
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={onKey}
          disabled={loading}
        />
        <button
          className="btn btn-primary"
          onClick={() => send(input)}
          disabled={loading || !input.trim()}
        >
          Send
        </button>
      </div>
    </div>
  );
}
