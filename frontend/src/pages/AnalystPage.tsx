import React, { useState } from 'react';
import { Bot, Send, ShieldCheck } from 'lucide-react';
import { apiRequest } from '@/services/api';
import { Card, CardHeader, Button, Input, Badge } from '@/components/ui/Primitives';

const QUICK_QUESTIONS = [
  'Am I profitable after charges?',
  'How much profit did I make today?',
  'How much did I lose this month?',
  'How much have I spent on brokerage?',
  'Which instrument has historically performed better?',
  'What was my worst trading day?',
  'How has my capital changed?',
  'On which days did I trade excessively?',
];

export function AnalystPage() {
  const [question, setQuestion] = useState('');
  const [history, setHistory] = useState<Array<any>>([]);
  const [loading, setLoading] = useState(false);

  const ask = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    setLoading(true);
    try {
      const res = await apiRequest('/analyst/ask', {
        method: 'POST',
        body: JSON.stringify({ question: trimmed }),
      });
      setHistory((prev) => [res, ...prev]);
      setQuestion('');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-2.5 rounded-lg border border-accent/30 bg-accent-soft px-4 py-3 text-xs text-ink">
        <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5 text-accent" />
        <div>
          <strong>Offline Local Analyst Mode active.</strong> Answers are generated deterministically from your SQLite database and exact calculation engine. External AI services are disabled by default — zero financial data ever leaves your computer.
        </div>
      </div>

      <Card>
        <CardHeader title="Ask About Your Trading Data" subtitle="Plain-English explanations backed strictly by verified ledger queries" />
        <div className="p-4 space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              ask(question);
            }}
            className="flex gap-2"
          >
            <Input
              placeholder="e.g. Am I profitable after charges?"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
            />
            <Button type="submit" disabled={loading}>
              <Send className="h-4 w-4" /> Ask
            </Button>
          </form>

          <div className="flex flex-wrap gap-2">
            {QUICK_QUESTIONS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => ask(q)}
                className="rounded-full border border-line bg-canvas px-3 py-1.5 text-xs text-ink-secondary hover:border-accent hover:text-ink transition-colors"
              >
                {q}
              </button>
            ))}
          </div>
        </div>
      </Card>

      <div className="space-y-3">
        {history.length === 0 ? (
          <Card className="p-8 text-center text-xs text-ink-muted">
            <Bot className="mx-auto mb-2 h-6 w-6 opacity-60" />
            Click a quick question above or type your own to inspect verified metrics.
          </Card>
        ) : (
          history.map((item, idx) => (
            <Card key={idx} className="p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold text-accent">{item.question}</div>
                <Badge tone="neutral">Deterministic SQL</Badge>
              </div>
              <p className="text-sm text-ink leading-relaxed">{item.answer}</p>
              {item.dataPoints?.length > 0 && (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 pt-1">
                  {item.dataPoints.map((dp: any, i: number) => (
                    <div key={i} className="rounded-md border border-line bg-canvas px-3 py-2 text-xs">
                      <div className="text-ink-muted">{dp.label}</div>
                      <div className="num mt-0.5 font-semibold text-ink">{dp.value}</div>
                    </div>
                  ))}
                </div>
              )}
              <div className="text-[10px] text-ink-muted">{item.disclaimer}</div>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}

