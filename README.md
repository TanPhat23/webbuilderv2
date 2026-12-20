# WebBuilder - Next.js Visual Web Builder

A modern, full-stack web builder application built with Next.js 15, TypeScript, and Tailwind CSS. This project allows users to create, edit, and manage web projects through a visual editor interface.

## 🚀 Tech Stack

- **Framework**: Next.js 15.3.3 with App Router
- **Language**: TypeScript 5
- **Styling**: Tailwind CSS 4 with PostCSS
- **Authentication**: Self-hosted Zitadel (BFF OIDC Authorization Code + PKCE S256 with AES-256-GCM encrypted httpOnly cookies)
- **State Management**: TanStack React Query (5.80.2)
- **UI Components**: Shadcn/ui components
- **Icons**: Lucide React
- **Runtime**: Bun (package manager)
- **Fonts**: Geist Sans & Geist Mono

## 📁 Project Structure

```
webbuilder/
├── public/                      # Static assets (icons, images)
├── src/
│   ├── app/                     # Next.js App Router (routing only, thin pages/layouts)
│   │   ├── (routes)/            # Main application routes
│   │   ├── api/                 # API routes
│   │   ├── globals.css          # Global styles & Tailwind config
│   │   └── layout.tsx           # Root layout with providers
│   ├── features/                # Feature-based modules (components, hooks, services, stores, etc.)
│   │   ├── ai/
│   │   ├── analytics/
│   │   ├── auth/
│   │   ├── chat/
│   │   ├── cms/
│   │   ├── collaboration/
│   │   ├── comments/
│   │   ├── dashboard/
│   │   ├── editor/
│   │   ├── eventworkflows/
│   │   ├── help/
│   │   ├── images/
│   │   ├── landing/
│   │   ├── notifications/
│   │   ├── pages/
│   │   ├── preview/
│   │   ├── profile/
│   │   ├── projects/
│   │   ├── projectsettings/
│   │   ├── richtexteditor/
│   │   ├── subscription/
│   │   ├── table/
│   │   ├── ui/
│   │   └── users/
│   ├── components/              # Shared UI components (shadcn/ui)
│   ├── lib/                     # Shared utility libraries (cn)
│   ├── providers/               # Global React context providers
│   ├── types/                   # Global TypeScript type definitions
│   ├── constants/               # Shared constants
│   ├── hooks/                   # Shared hooks and barrel file
│   ├── services/                # Shared services (apiclient, token)
│   ├── utils/                   # Shared utilities (errors, query, urlbuilder)
│   └── features/auth/server/    # Zitadel OIDC & encrypted session helpers
├── components.json              # Shadcn/ui configuration
├── next.config.ts               # Next.js configuration
├── package.json                 # Dependencies & scripts
├── postcss.config.mjs           # PostCSS configuration
└── tsconfig.json                # TypeScript configuration
```

## 🏗️ Architecture Overview

### 🛡️ Authentication & Authorization

- **Zitadel BFF OIDC**: Server-side Authorization Code + PKCE (S256) flow via `/api/auth/{login,callback,logout,session}`
- **Encrypted Sessions**: Chunked AES-256-GCM `HttpOnly` `SameSite=Lax` cookies (`wb_session`, `wb_oauth`) with automatic refresh-token rotation and zero tokens in `localStorage`
- **JWT Tokens**: `/api/gettoken` returns `{ tokenJWT }` with `Cache-Control: private, no-store` for Go API authentication
- **Route Protection**: Protected routes validate sessions via `auth()` in `@/features/auth/server/session`

### 🎨 Editor System

The visual editor supports multiple element types:

- **Base Elements**: Basic containers and frames
- **Form Elements**: Inputs, selects, buttons, forms
- **Data Elements**: Charts, data tables, lists
- **Layout Elements**: Frames with nested element support

### 📊 Element Types

```typescript
- BaseElement: Basic container elements
- FrameElement: Container with nested elements
- ButtonElement: Interactive buttons with actions
- InputElement: Form input fields
- SelectElement: Dropdown selects with options
- ListElement: Dynamic list containers
- ChartElement: Data visualizations (bar, line, pie, etc.)
- DataTableElement: Tabular data with sorting/filtering
- FormElement: Form containers with validation
- DataLoaderElement: API data binding and fetching
```

### 🔗 Databinding

The DataLoaderElement enables dynamic data binding by fetching data from APIs and binding it to child elements:

#### Basic Usage

1. **Add a DataLoaderElement** to your canvas
2. **Configure API settings** in the sidebar:
   - API URL (e.g., `https://jsonplaceholder.typicode.com/posts`)
   - HTTP Method (GET, POST, PUT, DELETE)
   - Authorization token (optional)
   - Request headers and body (optional)
3. **Add child elements** like Text, List, or Frame elements
4. **Bind data** by placing elements that can consume data (Text elements display data values, List elements iterate over arrays)

#### Data Binding Examples

**Simple Text Binding:**

- Add a Text element inside DataLoader
- The Text element will display the fetched data as a string

**List Binding:**

- Add a List element inside DataLoader
- If API returns an array, each item becomes a list item
- Add Text elements inside the List to display item properties

**Complex Binding:**

```json
// API Response: { "title": "Hello World", "items": ["item1", "item2"] }
{
  "DataLoader": {
    "settings": { "apiUrl": "https://api.example.com/data" },
    "elements": [
      { "type": "Text", "content": "" }, // Displays: Hello World
      {
        "type": "List",
        "elements": [
          { "type": "Text", "content": "" } // Displays: item1, item2
        ]
      }
    ]
  }
}
```

### 🔄 Data Flow

1. **Client-Side**: React Query manages server state and caching
2. **API Layer**: Custom services handle data fetching and mutations
3. **Backend Integration**: Go server API for data persistence
4. **Authentication**: Zitadel OIDC access tokens verified via JWKS for secure API communication

## 🚀 Getting Started

### Prerequisites

- Node.js 18+ or Bun
- Go server running on port 8080 (backend)

### Installation

1. **Clone the repository**

```bash
git clone <repository-url>
cd webbuilder
```

2. **Install dependencies**

```bash
bun install
# or
npm install
```

3. **Environment Setup**
   Create a `.env` file (see `.env.example`) with:

```env
# Zitadel OIDC (server-only; never prefix with VITE_)
ZITADEL_ISSUER=http://localhost:8085
ZITADEL_CLIENT_ID=your_zitadel_web_app_client_id
ZITADEL_CLIENT_SECRET=optional_for_confidential_web_app
ZITADEL_PROJECT_ID=your_zitadel_project_id
SESSION_SECRET=replace_with_at_least_32_bytes_of_random_secret

# Backend API & Base URL
VITE_BASE_URL=http://localhost:3000
VITE_API_URL=http://localhost:8080
VITE_GO_SERVER_URL=http://localhost:8080
```

4. **Run the development server**

```bash
bun dev
# or
npm run dev
```

5. **Open your browser**
   Navigate to [http://localhost:3000](http://localhost:3000)

## 📚 Key Features

### 🏠 Dashboard

- Project management interface
- User project listing
- Quick access to editor

### ✏️ Visual Editor

- Drag-and-drop element creation
- Real-time element positioning
- Style customization (CSS + Tailwind)
- Nested element support

### 🔍 Preview System

- Public project previews
- Responsive design testing
- Share functionality

### 🔐 Authentication

- Secure user registration/login
- Protected routes
- Session management
- Token-based API access

## 🛠️ Development

### Available Scripts

```bash
bun dev          # Start development server with Turbopack
bun build        # Build for production
bun start        # Start production server
bun lint         # Run ESLint
```

### Code Organization

- **Feature-Based Architecture**: Code is organized by feature domains (e.g., `editor`, `dashboard`, `projects`) under `src/features/`. Each feature encapsulates its own components, hooks, services, stores, schemas, and interfaces.
- **Thin Routing Layer**: The `src/app/` directory is strictly for routing, layouts, and API endpoints.
- **Shared Resources**: Global utilities, UI primitives (shadcn), providers, and types are kept at the root of `src/`.
- **Type Safety**: Comprehensive TypeScript coverage with Zod schemas for validation.

## 🎯 Future Enhancements

- Database integration with Prisma
- Real-time collaboration
- Advanced styling options
- Mobile editor support

## 📄 License

This project is private and not licensed for public use.

## 🤝 Contributing

This is a private project. Contact the maintainer for contribution guidelines.
