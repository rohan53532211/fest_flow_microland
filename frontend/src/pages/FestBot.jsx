import { ArrowRight, Bot, Calendar, Loader2, Send, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import Alert from '../components/ui/Alert';
import StatusBadge from '../components/ui/StatusBadge';
import { askFestBot } from '../services/festService';
import { formatDate, formatTimeRange } from '../utils/format';

const QUICK_PROMPTS = [
  'What are my active registrations?',
  'Which free events still have open seats?',
  'Tell me about EV01 and its team size.',
  'What events are happening on Feb 13?',
];

export default function FestBot() {
  const [messages, setMessages] = useState([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Hi! I am FestBot. Ask me about live event timings, venues, team sizes, open seats, or your own registrations. I am read-only—use Event Details or My Registrations to book or cancel.',
      source: 'fallback',
      notice: 'Grounded strictly in live FestFlow data.',
      referencedEvents: [],
    },
  ]);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState('');

  const sendQuestion = async (text) => {
    const cleaned = text.trim();
    if (!cleaned || isSending) return;

    setError('');
    const userMsg = { id: `u-${Date.now()}`, role: 'user', text: cleaned };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setIsSending(true);

    try {
      const res = await askFestBot(cleaned);
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: res.reply,
          source: res.source,
          notice: res.notice,
          referencedEvents: res.referencedEvents,
        },
      ]);
    } catch (err) {
      setError(err.message || 'FestBot could not answer right now. Please try again.');
    } finally {
      setIsSending(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    sendQuestion(input);
  };

  return (
    <main className="page">
      <header className="page-header">
        <div>
          <div className="eyebrow"><Bot size={14} /> Grounded assistant</div>
          <h1 className="page-title">FestBot</h1>
          <p className="page-subtitle">
            Read-only Q&A grounded in live PostgreSQL events and your own registrations.
          </p>
        </div>
      </header>

      <div className="chip-group" style={{ marginBottom: 16 }}>
        {QUICK_PROMPTS.map((prompt) => (
          <button
            key={prompt}
            type="button"
            className="chip"
            disabled={isSending}
            onClick={() => sendQuestion(prompt)}
          >
            <Sparkles size={13} /> {prompt}
          </button>
        ))}
      </div>

      {error && (
        <div style={{ marginBottom: 14 }}>
          <Alert type="error" title="FestBot error">{error}</Alert>
        </div>
      )}

      <section className="card chat-shell" aria-label="FestBot conversation">
        <div className="chat-messages">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`chat-bubble ${msg.role === 'user' ? 'chat-bubble--user' : 'chat-bubble--assistant'}`}
            >
              <div className="chat-bubble-head">
                <strong>{msg.role === 'user' ? 'You' : 'FestBot'}</strong>
                {msg.role === 'assistant' && msg.source && (
                  <StatusBadge
                    status={msg.source === 'gemini' ? 'attended' : 'available'}
                    label={msg.source === 'gemini' ? 'Gemini' : 'Live DB fallback'}
                  />
                )}
              </div>

              <div className="chat-bubble-text">{msg.text}</div>

              {msg.notice && <div className="chat-bubble-notice">{msg.notice}</div>}

              {msg.referencedEvents?.length > 0 && (
                <div className="event-ref-chips">
                  {msg.referencedEvents.map((ev) => (
                    <Link
                      key={ev.id}
                      to={`/participant/events/${ev.id}`}
                      className="event-ref-link"
                    >
                      <span>
                        <strong>{ev.name}</strong> ({ev.id}) · <Calendar size={12} style={{ display: 'inline', verticalAlign: '-1px' }} />{' '}
                        {formatDate(ev.date)} {formatTimeRange(ev.startTime, ev.endTime)} ·{' '}
                        {ev.isFull ? 'Full' : `${ev.seatsAvailable} left`}
                      </span>
                      <ArrowRight size={14} />
                    </Link>
                  ))}
                </div>
              )}
            </div>
          ))}

          {isSending && (
            <div className="chat-bubble chat-bubble--assistant">
              <div className="chat-bubble-text" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Loader2 size={16} className="spin" /> Checking live fest schedule…
              </div>
            </div>
          )}
        </div>

        <form onSubmit={handleSubmit} className="chat-input-row">
          <label htmlFor="festbot-input" className="sr-only">Ask FestBot a question</label>
          <input
            id="festbot-input"
            className="input"
            maxLength={500}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about events, venues, team sizes, open seats, or your registrations…"
            disabled={isSending}
          />
          <button
            type="submit"
            className="btn btn-primary"
            disabled={!input.trim() || isSending}
          >
            {isSending ? <Loader2 size={16} className="spin" /> : <Send size={16} />}
            Ask
          </button>
        </form>
      </section>
    </main>
  );
}
