import { useMutation } from "@tanstack/react-query";
import { ArrowRight, MessageCircleQuestion, Sparkles } from "lucide-react";
import { useState, type FormEvent } from "react";
import { api } from "../../services/api";
import type { ReportAssistantResponse } from "../../types/api";
import { Card } from "../ui/card";

const suggestions = [
  "Why was this verdict assigned?",
  "Which evidence supports or contradicts the claim?",
  "Are the sources independent and recent?",
  "What limitations or additional evidence matter?",
];

type ConversationTurn = { question: string; answer: ReportAssistantResponse };

export function ReportAssistant({ reportId }: { reportId: string }) {
  const [question, setQuestion] = useState("");
  const [turns, setTurns] = useState<ConversationTurn[]>([]);
  const [validationMessage, setValidationMessage] = useState("");
  const mutation = useMutation({
    mutationFn: (value: string) => api<ReportAssistantResponse>(`/history/${encodeURIComponent(reportId)}/assistant`, {
      method: "POST",
      body: JSON.stringify({ question: value }),
    }),
    onSuccess: (answer, submittedQuestion) => {
      setTurns((previous) => [...previous, { question: submittedQuestion, answer }]);
      setQuestion("");
      setValidationMessage("");
    },
  });

  function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = question.trim();
    if (value.length < 3) {
      setValidationMessage("Ask at least 3 characters about this report.");
      return;
    }
    if (value.length > 1000) {
      setValidationMessage("Questions must be 1,000 characters or fewer.");
      return;
    }
    mutation.mutate(value);
  }

  return (
    <Card className="report-assistant" aria-labelledby="report-assistant-title">
      <header className="report-assistant-heading">
        <span className="report-assistant-icon"><MessageCircleQuestion size={19} /></span>
        <div><p className="eyebrow">ASK ABOUT THIS REPORT</p><h3 id="report-assistant-title">Evidence Q&amp;A</h3></div>
      </header>
      <p className="report-assistant-intro">Answers use this saved report's retrieved records only. Facts, AI interpretation, uncertainty, and source links are shown separately. The assistant cannot verify content beyond the excerpts and metadata available here.</p>
      <div className="report-assistant-suggestions" aria-label="Suggested questions">
        {suggestions.map((suggestion) => <button key={suggestion} type="button" disabled={mutation.isPending} onClick={() => setQuestion(suggestion)}>{suggestion}</button>)}
      </div>
      <form className="report-assistant-form" onSubmit={ask}>
        <label className="sr-only" htmlFor="report-question">Ask a question about this report</label>
        <textarea id="report-question" rows={2} maxLength={1000} value={question} onChange={(event) => { setQuestion(event.target.value); setValidationMessage(""); }} placeholder="Ask about evidence, source independence, recency, or limitations…" />
        <div className="report-assistant-form-footer"><span>{question.length}/1,000</span><button type="submit" disabled={mutation.isPending || question.trim().length < 3}>{mutation.isPending ? "Checking report…" : "Ask assistant"} {mutation.isPending ? <Sparkles className="animate-pulse" size={15} /> : <ArrowRight size={15} />}</button></div>
      </form>
      {validationMessage && <p className="report-assistant-error" role="alert">{validationMessage}</p>}
      {mutation.error && <p className="report-assistant-error" role="alert">{mutation.error.message}</p>}
      {turns.length > 0 && <ol className="report-assistant-turns">{turns.map((turn, index) => {
        const citationsById = new Map(turn.answer.citations.map((citation) => [citation.id, citation]));
        const citedIds = [...new Set([...turn.answer.citationIds, ...turn.answer.facts.flatMap((fact) => fact.citationIds)])];
        return <li className="report-assistant-turn" key={`${index}-${turn.question}`}>
          <p className="report-assistant-question">{turn.question}</p>
          {turn.answer.facts.length > 0 && <section><h4>Facts from this report</h4><ul>{turn.answer.facts.map((fact, factIndex) => <li key={`${factIndex}-${fact.statement}`}>{fact.statement}{fact.citationIds.map((id) => {
            const citation = citationsById.get(id);
            return citation ? <a className="assistant-inline-citation" key={id} href={`#evidence-${id}`} aria-label={`Evidence ${id}: ${citation.title}`}>[{id}]</a> : null;
          })}</li>)}</ul></section>}
          <section><h4>Interpretation</h4><p>{turn.answer.interpretation}</p></section>
          <section><h4>Uncertainty and limitations</h4>{turn.answer.uncertainty.length ? <ul>{turn.answer.uncertainty.map((item, uncertaintyIndex) => <li key={`${uncertaintyIndex}-${item}`}>{item}</li>)}</ul> : <p>No additional uncertainty was returned. This does not establish certainty.</p>}</section>
          {citedIds.length > 0 && <section className="assistant-citations"><h4>Report sources cited</h4><ul>{citedIds.map((id) => {
            const citation = citationsById.get(id);
            if (!citation) return null;
            return <li key={id}><a href={`#evidence-${id}`}><strong>[{id}] {citation.title}</strong><span>{citation.publisher ?? citation.provider}</span></a><a className="assistant-original-link" href={citation.url} target="_blank" rel="noopener noreferrer nofollow">Open original source</a></li>;
          })}</ul></section>}
          <p className="report-assistant-disclaimer">AI-generated answer grounded in the saved report; not an independent fact-check or a substitute for reading the original sources.</p>
        </li>;
      })}</ol>}
    </Card>
  );
}
