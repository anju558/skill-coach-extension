const API = "http://127.0.0.1:8000";

type LoginResponse = {
  access_token: string;
};

export async function login(
  email: string,
  password: string
): Promise<string> {

  const body = new URLSearchParams();
  body.append("username", email);
  body.append("password", password);
  body.append("grant_type", "password");

  const res = await fetch(`${API}/api/auth/login`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: body.toString(),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(err);
  }

  const data = (await res.json()) as LoginResponse;
  return data.access_token;
}
