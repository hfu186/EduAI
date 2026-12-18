# EduSpace – Learning Management System

EduSpace is an LMS for IT education, featuring an AI chatbot, PDF-based quiz generation, course and assignment management, online payments, and learning progress tracking.

## Project Structure

```text
EduAI/
├── backend/   # Express API, MongoDB, Socket.IO, AI, payments
├── frontend/  # React + Vite
└── README.md
```

## Requirements

- Node.js 20+
- npm
- MongoDB (local or Atlas)
- Git (optional)

## Installation

Install dependencies from the project root:

```bash
cd backend
npm ci

cd ../frontend
npm ci
```

Create environment files:

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

On Windows PowerShell, use `Copy-Item` instead of `cp`.

## Backend Configuration

Configure `backend/.env`:

```env
PORT=5000
CLIENT_URL=http://localhost:5173
MONGO_URI=mongodb://127.0.0.1:27017/eduspace
JWT_SECRET=your-secure-secret
```

Optional integrations:

| Variables | Feature |
|---|---|
| `GOOGLE_API_KEY`, `GEMINI_API_KEY` | Embeddings and AI vision |
| `GROQ_API_KEY` | AI chatbot |
| `PINECONE_API_KEY`, `PINECONE_INDEX` | RAG vector storage |
| `CLOUD_NAME`, `API_KEY`, `API_SECRET` | Cloudinary uploads |
| `MAIL_HOST`, `MAIL_PORT`, `MAIL_USER`, `MAIL_PASS` | Email and OTP |
| `PAYOS_CLIENT_ID`, `PAYOS_API_KEY`, `PAYOS_CHECKSUM_KEY` | QR payments |

Optional services only require configuration when using their corresponding features.

## Run Locally

**1. Start MongoDB** (if using a local instance).

**2. Start the backend:**

```bash
cd backend
node server.js
```

Backend: `http://localhost:5000`

Health check:

```bash
curl http://localhost:5000/api/health
```

**3. Start the frontend in a separate terminal:**

```bash
cd frontend
npm run dev
```

Frontend: `http://localhost:5173`

Ensure `frontend/.env` contains:

```env
VITE_APP_URL=http://localhost:5000/api/
```

## Demo Workflow

1. Open `http://localhost:5173`.
2. Register and log in.
3. Browse available courses.
4. Create courses and add content according to account permissions.
5. Test AI, uploads, email, and payment features after configuring the required API keys.

**Note:** No default demo accounts or seed data are provided. Register an account and create the required data manually.

## Production Build

```bash
cd frontend
npm run build
```

Output: `frontend/dist`.

## Troubleshooting

- **Database connection failed:** Check MongoDB status and `MONGO_URI`.
- **Frontend cannot connect:** Verify backend port and `VITE_APP_URL`.
- **CORS or Socket.IO errors:** Ensure `CLIENT_URL` matches the frontend URL.
- **AI, upload, email, or payment errors:** Verify API keys, permissions, and service quotas.

## Security

- Never commit `.env` files or expose API keys.
- Use strong, unique secrets.
- Keep development and production credentials separate.
