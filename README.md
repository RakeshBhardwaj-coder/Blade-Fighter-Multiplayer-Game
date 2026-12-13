# BladeFight.io ⚔️

A top-down fantasy multiplayer endless survival arena built with React, Vite, Tailwind CSS v4, Phaser, and Express.

---

## 🚀 Quick Start in VS Code

### 1. Open in VS Code
Open the root directory of this repository in VS Code.

### 2. Install Dependencies
Open a terminal in VS Code (`Ctrl + \`` or `Cmd + \``) and run:
```bash
npm install
```

### 3. Start Development Server
```bash
npm run dev
```
The server will boot with Vite and the local API on:
👉 **[http://localhost:3000](http://localhost:3000)**

Hot Module Replacement (HMR) and fast refresh are active during development.

---

## 🛠 Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Starts the full development server (Express + Vite HMR) on `http://localhost:3000` |
| `npm run dev:vite` | Runs standalone Vite dev server |
| `npm run build` | Compiles TypeScript and creates optimized production assets in `dist/` |
| `npm run preview` | Previews the production build locally |
| `npm run lint` | Runs TypeScript type checking (`tsc --noEmit`) |
| `npm start` | Starts the production Node.js server from `dist/` |

---

## ⚙️ Environment Variables (Optional)
Copy `.env.example` to `.env` if you want to customize local settings:
```bash
cp .env.example .env
```
- `PORT`: Server port (default: `3000`)
- `VITE_PHOTON_APP_ID`: Photon Realtime App ID for online room matchmaking
- `CRAZYGAMES_ENABLED`: Toggle CrazyGames SDK integration (`true` or `false`)
