import * as vscode from "vscode";

/* -------------------- TYPES -------------------- */

export type AnalyzeResponse = {
  analysis: {
    has_error: boolean;
    confidence_score: number;
    simple_explanation: string;
    corrected_code: string;
    next_steps: string[];
  };
};

type AskResponse = {
  answer: string[] | string;
};

const API_BASE = "http://127.0.0.1:8000/api";

/* -------------------- ANALYZE CODE -------------------- */

export async function analyzeCode(
  context: vscode.ExtensionContext,
  language: string,
  code: string,
  related_context: string[] = []
): Promise<AnalyzeResponse> {

  const token = await context.secrets.get("skillcoach.token");
  if (!token) throw new Error("LOGIN_REQUIRED");

  const res = await fetch(`${API_BASE}/analyze/code`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      language,
      code,
      diagnostics: related_context.join("\n")
    })
  });

  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`ANALYZE_FAILED_${res.status}: ${txt}`);
  }

  const data = (await res.json()) as AnalyzeResponse;

  // ✅ FIXED: Added trailing slash + correct skill tracking
  try {
    await fetch(`${API_BASE}/events/`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({
        language,
        event_type: "code_analysis",
        skill_gaps: data.analysis.has_error ? [language] : [],
        message: data.analysis.simple_explanation
      })
    });
  } catch {
    console.log("Event logging failed");
  }

  return data;
}

/* -------------------- ASK SKILL COACH -------------------- */

export async function askSkillCoach(
  context: vscode.ExtensionContext,
  question: string,
  related_context: string[]
): Promise<string> {

  const token = await context.secrets.get("skillcoach.token");
  if (!token) throw new Error("LOGIN_REQUIRED");

  const res = await fetch(`${API_BASE}/rag/ask`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({ question })
  });

  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`ASK_FAILED_${res.status}: ${txt}`);
  }

  const data = (await res.json()) as AskResponse;

  return Array.isArray(data.answer)
    ? data.answer.join("\n")
    : data.answer;
}