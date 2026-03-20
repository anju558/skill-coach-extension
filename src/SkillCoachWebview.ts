import * as vscode from "vscode";
import { analyzeCode, askSkillCoach } from "./api";

/* ---------------- TYPES ---------------- */

type ChatMessage = {
  role: "user" | "assistant";
  text: string;
};

type AnalysisResult = {
  confidence_score: number;
  simple_explanation: string;
  corrected_code: string;
  next_steps: string[];
  has_error: boolean;
};

/* ---------------- PROVIDER ---------------- */

export class SkillCoachWebviewProvider
  implements vscode.WebviewViewProvider {

  private view?: vscode.WebviewView;
  private lastAnalysis?: AnalysisResult;

  private sessionFiles = new Map<string, string>();
  private MAX_SESSION_FILES = 5;

  constructor(private context: vscode.ExtensionContext) {}

  /* ---------------- INIT ---------------- */

  resolveWebviewView(view: vscode.WebviewView) {
    this.view = view;
    view.webview.options = { enableScripts: true };

    vscode.window.onDidChangeActiveTextEditor(() => this.runAnalysis());
    vscode.workspace.onDidSaveTextDocument(() => this.runAnalysis());

    view.webview.onDidReceiveMessage(async (msg) => {
      if (msg.type === "ask") {
        await this.handleAsk(msg.text);
      }

      if (msg.type === "clear-chat") {
        this.context.globalState.update("skillcoach.chat", []);
        this.renderUI();
      }
    });

    this.runAnalysis();
  }

  /* ---------------- ANALYSIS ---------------- */

  private async runAnalysis() {
    if (!this.view) return;

    const editor = vscode.window.activeTextEditor;
    if (!editor) {
      this.render("<p>Open a file to start analysis.</p>");
      return;
    }

    try {
      const allFiles = await vscode.workspace.findFiles(
        "**/*",
        "**/{node_modules,venv,.git,dist}/**"
      );

      const sessionContext = Array.from(this.sessionFiles.values()).join("\n\n");

      const result = await analyzeCode(
        this.context,
        editor.document.languageId,
        editor.document.getText(),
        sessionContext ? [sessionContext] : []
      );

      const analysis: AnalysisResult = result.analysis;

      this.lastAnalysis = analysis;

      const fileKey = editor.document.uri.toString();
      this.sessionFiles.set(fileKey, analysis.simple_explanation);

      if (this.sessionFiles.size > this.MAX_SESSION_FILES) {
        const firstKey = this.sessionFiles.keys().next().value;
        if (firstKey) this.sessionFiles.delete(firstKey);
      }

      this.renderUI(allFiles.length);
    } catch {
      this.render("<p>⚠ Backend error. Ensure backend & login are working.</p>");
    }
  }

  /* ---------------- ASK MODE ---------------- */

  private async handleAsk(text: string) {
    if (!text.trim()) return;

    this.addChat({ role: "user", text });
    this.addChat({ role: "assistant", text: "Thinking..." });
    this.renderUI();

    try {
      const sessionContext = Array.from(this.sessionFiles.values()).join("\n\n");

      const answer = await askSkillCoach(
        this.context,
        text,
        sessionContext ? [sessionContext] : []
      );

      this.replaceLastAssistant(answer);
    } catch {
      this.replaceLastAssistant("Failed to get response.");
    }

    this.renderUI();
  }

  /* ---------------- CHAT STATE ---------------- */

  private getChat(): ChatMessage[] {
    return this.context.globalState.get("skillcoach.chat", []);
  }

  private addChat(msg: ChatMessage) {
    const chat = this.getChat();
    chat.push(msg);
    this.context.globalState.update("skillcoach.chat", chat);
  }

  private replaceLastAssistant(text: string) {
    const chat = this.getChat();
    const last = chat.length - 1;

    if (chat[last]?.role === "assistant") {
      chat[last].text = text;
      this.context.globalState.update("skillcoach.chat", chat);
    }
  }

  /* ---------------- UI RENDER ---------------- */

  private renderUI(totalFiles: number = 0) {
    if (!this.lastAnalysis) {
      this.render("<p>Analyzing...</p>");
      return;
    }

    this.render(
      this.formatUI(
        totalFiles,
        this.sessionFiles.size,
        this.lastAnalysis
      )
    );
  }

  private render(body: string) {
    if (!this.view) return;

    this.view.webview.html = `
<!DOCTYPE html>
<html>
<head>
<meta http-equiv="Content-Security-Policy"
      content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline';">
</head>
<body style="background:#1e1e1e;color:#ddd;font-family:system-ui;padding:16px;line-height:1.6;">
${body}
<script>
  const vscode = acquireVsCodeApi();
  function ask() {
    const q = document.getElementById("q");
    vscode.postMessage({ type:"ask", text:q.value });
    q.value="";
  }
  function clearChat() {
    vscode.postMessage({ type:"clear-chat" });
  }
</script>
</body>
</html>`;
  }

  private formatUI(
    totalFiles: number,
    sessionFiles: number,
    analysis: AnalysisResult
  ): string {

    const scoreLabel =
      analysis.confidence_score >= 75 ? "High" :
      analysis.confidence_score >= 40 ? "Medium" : "Low";

    const fixSection = analysis.has_error && analysis.corrected_code
      ? `
<h3> Suggested Fix</h3>
<pre style="background:#2d2d2d;padding:10px;border-radius:6px;">
${analysis.corrected_code}
</pre>`
      : "";

    return `
<h3> Project Overview</h3>
<p>${totalFiles} files detected</p>
<p>${sessionFiles} files analyzed in this session</p>

<h3> Project Skill Level</h3>
<p><b>${scoreLabel}</b></p>

<h3> Project Explanation</h3>
<p>${analysis.simple_explanation || "AI temporarily unavailable."}</p>

${fixSection}

<h3> Project Improvement Steps</h3>
<ul>
${analysis.next_steps.map(s => `<li>${s}</li>`).join("")}
</ul>

<h3> Ask Skill Coach</h3>
<div>
${this.getChat()
  .filter(m => !m.text.toLowerCase().includes("related project context"))
  .map(m =>
    `<p style="margin-bottom:6px;">
      <b>${m.role === "user" ? "You" : "Coach"}:</b> ${m.text}
    </p>`
  ).join("")}
</div>

<input id="q" placeholder="Ask about this project..." style="width:100%;padding:6px;margin-top:8px;" />

<div style="margin-top:8px;">
  <button onclick="ask()">Ask</button>
  <button onclick="clearChat()">Clear</button>
</div>
`;
  }
}