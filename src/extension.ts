import * as vscode from "vscode";
import { SkillCoachWebviewProvider } from "./SkillCoachWebview";
import { login } from "./auth";

export function activate(context: vscode.ExtensionContext) {
  console.log(" Skill Coach activated");

  // ✅ Register WEBVIEW VIEW PROVIDER (NOT tree provider)
  const provider = new SkillCoachWebviewProvider(context);

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(
      "skillCoachAnalysis", // MUST MATCH package.json
      provider,
      { webviewOptions: { retainContextWhenHidden: true } }
    )
  );

  // Login command
  context.subscriptions.push(
    vscode.commands.registerCommand("skillCoach.login", async () => {
      const email = await vscode.window.showInputBox({
        prompt: "Enter your email",
        ignoreFocusOut: true,
      });
      if (!email) return;

      const password = await vscode.window.showInputBox({
        prompt: "Enter your password",
        password: true,
        ignoreFocusOut: true,
      });
      if (!password) return;

      try {
        const token = await login(email, password);
        await context.secrets.store("skillcoach.token", token);

        vscode.window.showInformationMessage(" Login successful");
      } catch {
        vscode.window.showErrorMessage("Login failed");
      }
    })
  );
}

export function deactivate() {}
