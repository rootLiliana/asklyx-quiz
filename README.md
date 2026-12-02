# 🦉 Lilihoot

Plataforma educativa para clases en vivo: quizzes en tiempo real tipo Kahoot, material de cada sesión, prácticas para casa, asistencia y reportes del avance de cada alumna. Nació para las sesiones de **Tecnolochicas PRO** (Ciencia de Datos) y hoy la usan alrededor de **100 chicas** por sesión.

## ❤️ Agradecimientos

A todas las participantes de Tecnolochicas PRO que probaron Lilihoot desde el primer MVP (con más de 50 usuarias simultáneas) y nos ayudaron a convertirlo en lo que es hoy.

## 🚀 Demo

- Frontend: https://asklyx-quiz-sandy.vercel.app
- Backend: https://asklyx-quiz.onrender.com

---

## ✨ Qué hace

### Para las alumnas

- **Cuenta propia**: registro e inicio de sesión con nickname; se inscriben a su grupo.
- **Juego en vivo** (`/join` → `/quiz`): entran con el código o el QR, contestan desde el celular y ven cuánto vale la pregunta según el tiempo que queda.
  - La respuesta correcta y la explicación **se revelan cuando se acaba el tiempo** (o cuando ya contestaron todas), para que nadie pueda soplarla.
- **Rompehielos**: pregunta abierta antes de empezar el quiz.
- **Podio animado**: cortina de nubes, redoble de tambores, lechuzas y confeti. Las que empatan en puntaje **comparten lugar** ("¡Empate en tercer lugar!").
- **Mi grupo** (`/mi-grupo`): material de cada sesión (lecturas y páginas HTML interactivas) y prácticas publicadas.
- **Prácticas** (`/practica/:id`): opción múltiple, respuesta corta, "¿qué imprime este código?" y escribir código. Se pueden repetir; cuenta el mejor intento.
- **Mis resultados** (`/mis-resultados`): su historial de quizzes en vivo y prácticas.
- **¿Olvidaste tu contraseña?**: con su correo y su nickname eligen una nueva.

### Para las hosts (Control Center, `/host`)

- **Sesión en vivo**: elegir grupo, clase y quiz, el tiempo por pregunta y lanzar el juego con código y QR.
  - Pantalla para proyectar: pregunta con cronómetro, **Revelar respuesta**, cuántas eligieron cada opción, el **error más común** y el ranking entre preguntas.
  - Al terminar: ranking final, % de aciertos por pregunta y la asistencia se registra sola.
- **Clases**: calendario por grupo; crear una sesión para varios grupos a la vez.
- **Material**: lecturas por bloques o páginas HTML interactivas, con quién las abrió y quién falta.
- **Quizzes**: editor visual (2 a 6 opciones, explicación, sin opciones repetidas), duplicar y biblioteca.
- **Prácticas**: editor por tipo de pregunta y resultados por alumna.
- **Asistencia**: tabla alumnas × clases (la admin la puede editar).
- **Resultados**: promedio por quiz y por sesión, detalle por pregunta y el historial de cada alumna.
- **Reporte** 📊: por alumna (asistencia, Lilihoot jugados con puntos y % de aciertos, prácticas) con una calificación "con la mano", una etiqueta amable y un comentario de qué reforzar. Se filtra por **grupo, módulo o clase** y se **descarga para Excel**.
- **Usuarias**: restablecer contraseñas; la admin da o quita el rol de host.

### Roles

| Rol | Puede |
| --- | --- |
| Alumna | Jugar, ver su material, hacer prácticas y ver sus resultados |
| Host | Todo el Control Center (sin editar asistencia ni roles) |
| Admin | Lo de la host + editar asistencia y dar o quitar el rol de host |

---

## 🏆 Puntos y calificación

**Puntos del juego en vivo** (los calcula el servidor con su propio reloj):

```
puntos = segundos restantes × 100   (solo si la respuesta es correcta)
```

Con 20 s por pregunta, contestar bien con 15 s restantes da 1,500 puntos. Hay 1.5 s de tolerancia por la red; una respuesta tarde vale 0.

**Reporte "con la mano"** (criterios en `src/lib/studentReport.ts`):

- Retardo y falta justificada cuentan como asistencia.
- En los Lilihoot cuenta el % de aciertos (no los puntos); con 2 o más jugados no cuenta el más bajo, y faltar no cuenta como 0.
- En prácticas cuenta el mejor intento.
- Calificación: 40% asistencia + 40% Lilihoot + 20% prácticas, +5 puntos para todas, sin pasar de 100.

---

## 🛠️ Tecnologías

**Frontend**: React 19, TypeScript, Vite, Tailwind CSS 4, Framer Motion, React Router, React Confetti, react-qr-code, Prism (resaltado de código).

**Backend**: Node.js, Express 5, TypeScript, MySQL (`mysql2`, compatible con TiDB), Nodemailer.

**Despliegue**: Vercel (frontend) y Render (backend).

El juego en vivo usa *polling* cada 2 segundos y el cronómetro se sincroniza con el servidor.

---

## 📂 Estructura

```
asklyx-quiz/
├── src/                      # Frontend
│   ├── pages/                # Home, Join, Quiz, IceBreaker, Podium, Host, MyGroup, Practice, MyResults…
│   ├── components/
│   │   ├── host/             # Paneles del Control Center (LiveGame, Report, Results, Attendance…)
│   │   ├── practice/         # Reproductor de prácticas
│   │   └── ui/               # Sistema de diseño "Noche y perla" (Button, Card, Owl, TimerRing…)
│   ├── lib/                  # Lógica compartida (ranking con empates, reporte, calificación…)
│   ├── demo/                 # Vista previa con API simulada
│   └── types/
├── server/                   # Backend
│   ├── src/
│   │   ├── index.ts          # Rutas del juego en vivo y arranque
│   │   ├── gameManager.ts    # Estado de los juegos en memoria
│   │   ├── auth/ users/ groups/ classes/ attendance/
│   │   ├── quizzes/ quizSessions/ results/ practice/ materials/
│   │   └── *.test.ts
│   └── migrations/           # SQL (no se versiona: ver abajo)
├── demo.html                 # Entrada de la vista previa
└── vite.demo.config.ts
```

---

## 🔧 Correr en local

### 1. Base de datos

Necesitas MySQL 8 (o TiDB). Crea la base, carga el esquema base y aplica los archivos de `server/migrations/` en orden por fecha.

> `server/migrations/` está en `.gitignore`: pide el esquema y las migraciones a quien mantiene el proyecto.

### 2. Variables de entorno

Copia `.env.example` a `.env` en la raíz del proyecto (el servidor lo lee desde `server/` o desde la carpeta de arriba) y llena los datos:

```env
VITE_API_URL=http://localhost:3001

DB_HOST=localhost
DB_PORT=3306
DB_USER=...
DB_PASSWORD=...
DB_NAME=quiz
DB_SSL=false

APP_URL=http://localhost:5173
# Sin SMTP_HOST, el enlace de "olvidé mi contraseña" se imprime en la consola del servidor.
SMTP_HOST=
```

### 3. Backend

```bash
cd server
npm install
npm run dev        # http://localhost:3001
```

### 4. Frontend

```bash
npm install
npm run dev        # http://localhost:5173
```

### Vista previa sin servidor

Para revisar el diseño sin base de datos ni backend:

```bash
npx vite --config vite.demo.config.ts
# abre http://localhost:5173/demo.html
```

Trae datos de ejemplo y un panel para saltar entre pantallas (Inicio, Quiz, Control Center, Podio). En el Control Center puedes lanzar un juego y las alumnas de ejemplo contestan solas. `npm run build:demo` genera la versión estática en `dist-demo/`.

### Pruebas y calidad

```bash
cd server && npm test   # pruebas del backend (node:test)
npm run lint            # ESLint
npm run build           # typecheck + build del frontend
```

---

## 💡 Próximas ideas

- WebSockets en lugar de polling para el juego en vivo
- Exportar el reporte como `.xlsx` con una hoja por módulo
- Versionar las migraciones de la base de datos

---

## 👩‍💻 Autora

**Rocío Liliana Estevez**

Proyecto educativo para Tecnolochicas PRO y sesiones de formación en Ciencia de Datos.

GitHub: https://github.com/rootLiliana
