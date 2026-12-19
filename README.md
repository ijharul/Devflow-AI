# DevFlow — Developer Workflow & Architecture Workspace

[![Live Demo](https://img.shields.io/badge/Live_Demo-devflow--ai--rust.vercel.app-141413?style=flat-square&logo=vercel&logoColor=white)](https://devflow-ai-rust.vercel.app)
[![Stack](https://img.shields.io/badge/Stack-MERN_%7C_OAuth_2.0_%7C_Groq-D94826?style=flat-square)](https://github.com/ijharul/Devflow-AI)

**DevFlow** is a full-stack developer workspace for drafting system diagrams, debugging backend errors, comparing architectural approaches, and preparing deployment configurations in one place. The interface uses a calm editorial layout with a warm drafting-paper light mode and a charcoal dark mode.

**Live Frontend:** [devflow-ai-rust.vercel.app](https://devflow-ai-rust.vercel.app)

---

## Key Features

- **Editorial Workspace & Themes:** Warm drafting-paper light mode and charcoal dark mode, paired with a live dashboard reflecting recent workspace activity.
- **Command Palette (`Ctrl+K`):** Jump quickly between pages, tools, and actions from anywhere in the workspace.
- **Architecture & Diagram Workspace:** Draft and compare system architectures with Mermaid diagrams featuring zoom controls, export, and handoff into the interactive diagram editor.
- **Deployment & Repo Workflows:** Generate Docker and cloud deployment configs, inspect code, and work directly against connected GitHub repositories.
- **Error Debugger & Safe Rendering:** Inspect backend error traces, root causes, and suggested fixes rendered through safe markdown formatting.
- **Auth & Security:** JWT sessions plus Google and GitHub OAuth 2.0 sign-in, protected routes, security headers, input sanitization, and tiered rate limiting.

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19 (Vite), Tailwind CSS, Mermaid |
| **Backend** | Node.js, Express 5, REST APIs |
| **Database** | MongoDB Atlas |
| **Auth** | JWT, Google OAuth 2.0, GitHub OAuth 2.0 |
| **LLM Engine** | Groq API (LLaMA 3.3 70B) |
| **Hosting** | Vercel (Frontend), Render (Backend) |

---

## Project Structure

```text
Devflow-AI/
├── .github/workflows/  # CI (server checks/tests, client lint/build, Docker builds)
├── client/             # React + Vite frontend
├── server/             # Node.js + Express backend
├── docker-compose.yml
└── README.md
```

---

## Local Setup

```bash
git clone https://github.com/ijharul/Devflow-AI.git
cd Devflow-AI

# Install dependencies
cd server && npm install
cd ../client && npm install
```

Configure `server/.env` using `server/.env.example`, then run locally:

```bash
# Terminal 1 — Backend
cd server && npm run dev

# Terminal 2 — Frontend
cd client && npm run dev
```

### Verification

```bash
# Run server tests
cd server && npm test

# Lint and build the client
cd client && npm run lint && npm run build
```

Docker image builds (matching CI):

```bash
docker build -t devflow-server ./server
docker build --build-arg VITE_API_URL=/api -t devflow-client ./client
```

---

## Screenshots

### Dashboard
<img width="1918" height="988" alt="DevFlow Dashboard" src="https://github.com/user-attachments/assets/d7ca538e-977e-40bb-bcba-a1a3bd90732b" />

<details>
<summary><strong>More Screenshots (Authentication, Diagrams, Comparison & Editor)</strong></summary>
<br />
<img width="1918" height="988" alt="Login Page" src="https://github.com/user-attachments/assets/8b7fa8b2-de93-495f-ba56-97686afcc85a" />
<img width="1918" height="988" alt="Signup Page" src="https://github.com/user-attachments/assets/4020f50f-7a1b-426f-bfbf-76487a593cd7" />
<img width="1918" height="988" alt="Dashboard Overview" src="https://github.com/user-attachments/assets/98b74734-faff-4d58-b20d-4027fa347b33" />
<img width="1918" height="987" alt="Architecture Generator" src="https://github.com/user-attachments/assets/d3e48f44-1bc5-44f6-b726-63eb0c9d1df2" />
<img width="1918" height="990" alt="Deployment Configs" src="https://github.com/user-attachments/assets/d2fbbd97-0f85-4c1a-bec0-5837e14f4b3b" />
<img width="1918" height="997" alt="GitHub Repository View" src="https://github.com/user-attachments/assets/a01b05a6-9b10-4484-b70e-0df9781b656a" />
<img width="1918" height="992" alt="Architecture Comparison" src="https://github.com/user-attachments/assets/89f8ee84-a732-4c99-aee7-07176fb51fe0" />
<img width="1918" height="985" alt="Diagram Editor" src="https://github.com/user-attachments/assets/255c65e2-3ddb-4bd1-8578-107d6eab97f0" />
</details>

---

## Author

**Ijharul Haque** — [Portfolio](https://ijharul-haque.vercel.app) · [GitHub](https://github.com/ijharul) · [LinkedIn](https://www.linkedin.com/in/ijharul-haque-896394300/)
