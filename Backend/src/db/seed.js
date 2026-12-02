require("dotenv").config();
const bcrypt = require("bcryptjs");
const { pool, withTransaction } = require("../config/db");

const PASSWORD = "Test@1234";
const DAY = 86400000;
const COLUMNS = ["Todo", "In Progress", "Review", "Done"];

const USERS = [
    {key: "alex", name: "Alex Rivera", email: "alex@timetoprogram.com"},
    {key: "maya", name: "Maya Chen", email: "maya@timetoprogram.com" },
    {key: "diego", name: "Diego Santos", email: "diego@timetoprogram.com"},
    {key: "priya", name: "Priya Nair", email: "priya@timetoprogram.com" },
    {key: "sam", name: "Sam Okafor", email: "sam@timetoprogram.com" },
    {key: "lena", name: "Lena Fischer", email: "lena@timetoprogram.com"},
];

const BOARDS = [
    {
        title: "Product Roadmap Q4",
        description: "Core feature planning, milestones, and release tracking for Q4.",
        color: "#6366f1",
        owner: "alex",
        members: ["maya", "diego", "priya"],
        updatedDaysAgo: 0,
        tasks: [
            "Finalize AI sprint summary prompt",
            "Design board filter bar",
            "Set up WebSocket reconnection handler",
            "Audit database indexes for task queries",
            "Write release notes for v1.2",
        ],
    },
    {
        title: "Frontend Redesign",
        description: "UI refresh for Kanban columns, drag-and-drop cards, and dark mode.",
        color: "#ec4899",
        owner: "alex",
        members: ["maya", "lena"],
        updatedDaysAgo: 1,
        tasks: [
            "Update task card spacing and typography",
            "Implement smooth drag-and-drop ghost preview",
            "Build dark mode color tokens",
            "Responsive mobile column switcher",
        ],
    },
    {
        title: "Backend API Hardening",
        description: "Authentication, rate limiting, validation, and error handling improvements.",
        color: "#10b981",
        owner: "alex",
        members: ["diego", "priya", "sam", "lena"],
        updatedDaysAgo: 2,
        tasks: [
            "Add JWT refresh token rotation",
            "Validate board color hex inputs",
            "Add request rate limiting on auth routes",
            "Standardize ApiError responses",
            "Log structured activity metadata",
            "Load test Socket.IO board broadcasts",
        ],
    },
    {
        title: "Mobile App MVP",
        description: "Cross-platform companion app for quick task capture and notifications.",
        color: "#3b82f6",
        owner: "alex",
        members: ["sam"],
        updatedDaysAgo: 4,
        tasks: [
            "Set up push notification tokens",
            "Build offline task queue",
            "Create quick-add floating button",
        ],
    },
    {
        title: "AI Copilot Integration",
        description: "Gemini-powered task generation, summarization, and priority suggestions.",
        color: "#8b5cf6",
        owner: "alex",
        members: ["priya", "maya", "sam"],
        updatedDaysAgo: 3,
        tasks: [
            "Stream AI task breakdown responses",
            "Add fallback when AI quota is exceeded",
            "Create prompt evaluation dataset",
            "Display AI suggestion badges",
            "Track AI endpoint latency",
        ],
    },
    {
        title: "Launch Marketing & Docs",
        description: "Landing page copy, onboarding guide, and launch day checklist.",
        color: "#f59e0b",
        owner: "alex",
        members: ["lena", "maya"],
        updatedDaysAgo: 6,
        tasks: [
            "Write API quickstart documentation",
            "Record 2-minute product walkthrough",
            "Design social launch graphics",
            "Set up demo workspace seed script",
        ],
    },
    {
        title: "Design System & Accessibility",
        description: "Component library, keyboard navigation, and WCAG AA compliance.",
        color: "#14b8a6",
        owner: "maya",
        members: ["alex", "lena", "priya"],
        updatedDaysAgo: 2,
        tasks: [
            "Keyboard navigation for Kanban columns",
            "Audit modal focus trapping",
            "Standardize avatar fallback initials",
            "Verify screen reader announcements",
            "Document button and badge variants",
        ],
    },
    {
        title: "DevOps & CI/CD Pipeline",
        description: "Automated testing, Docker builds, database migrations, and monitoring.",
        color: "#ef4444",
        owner: "diego",
        members: ["alex", "sam"],
        updatedDaysAgo: 5,
        tasks: [
            "Add GitHub Actions lint and test workflow",
            "Containerize backend with multi-stage Dockerfile",
            "Configure automated PostgreSQL backups",
            "Set up healthcheck endpoint monitoring",
        ],
    },
];

const COL_CYCLE = [0, 1, 1, 2, 3, 0, 2, 3, 1, 3, 0, 1];
const PRIO_CYCLE = ["medium", "high", "low", "urgent", "medium", "high", "low", "urgent"];
const DUE_CYCLE = [-9, 2, null, 5, -2, 14, 1, null, 20, -4, 6, 9, 3, null, 12, -1, 7];

const run = async () => {
    await withTransaction (async (c) => {
        await c.query("DELETE FROM users WHERE email = ANY($1)", [
        USERS.map((u) => u.email.toLowerCase()),
        ]);

        const hash = await bcrypt.hash (PASSWORD, 10);
        const uid = {};
        for (const u of USERS) { 
            const { rows } = await c.query(
                `INSERT INTO users (name, email, password_hash, created_at)
                VALUES ($1, $2, $3, now() - interval '60 days') RETURNING id`,
                [u.name, u.email.toLowerCase(), hash]
            );
            uid[u.key] = rows[0].id;
        }
        let taskTotal = 0;

        for (const b of BOARDS) {
            const ownerId = uid[b.owner];
            const updatedAt = new Date(Date.now() - b.updatedDaysAgo * DAY);

            const { rows: br } = await c.query(
                `INSERT INTO boards (title, description, color, owner_id, created_at, updated_at)
                VALUES ($1, $2, $3, $4, now() - interval '45 days', $5) RETURNING id`,
                [b.title, b.description, b.color, ownerId, updatedAt]
            );
            const boardId = br[0].id;
            
            let memberKeys = [b.owner, ...b.members];
            if (!memberKeys.includes("alex")) memberKeys.push("alex");
            memberKeys = [...new Set(memberKeys)];

            for (let mi = 0; mi < memberKeys.length; mi++) {
                const mk = memberKeys[mi];
                const role = mk === b.owner ? "owner": mi === 1 ? "admin": "member";
                await c.query(
                    `INSERT INTO board_members (board_id, user_id, role)
                    VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
                    [boardId, uid[mk], role]
                );
            }

            const colIds = [];
            for (let i = 0; i < COLUMNS.length; i++) {
                const { rows: cr } = await c.query(
                    `INSERT INTO columns (board_id, title, position) VALUES ($1, $2, $3) RETURNING id`,
                    [boardId, COLUMNS[i], (i + 1) * 1000]
                );
                colIds.push(cr[0].id);
            }
            const assignPool = ["alex", "alex", ...memberKeys];

            for (let i = 0; i < b.tasks.length; i++) {
                const colIdx = COL_CYCLE[i % COL_CYCLE.length];
                const priority = PRIO_CYCLE[(i + b.title.length) % PRIO_CYCLE.length];
                const offset = DUE_CYCLE[(i + b.tasks.length) % DUE_CYCLE.length];
                const dueDate = offset === null ? null : new Date(Date.now() + offset * DAY);
                const assigneeKey = i % 5 === 4 ? null : assignPool[i % assignPool.length];
                const assigneeId = assigneeKey ? uid[assigneeKey] : null;

                await c.query(
                    `INSERT INTO tasks
                    (board_id, column_id, title, description, priority, due_date, assignee_id, position, created_by, created_at, updated_at)
                     VALUES ($1,$2,$3,$4,$5, $6,$7,$8,$9, now() - interval '20 days', $10)`,
                    [
                        boardId,
                        colIds[colIdx],
                        b.tasks[i],
                        i % 3 === 0 ? `${b.tasks[i]} details and acceptance criteria.` : null,
                        priority,
                        dueDate,
                        assigneeId,
                        (i + 1) * 1000,
                        ownerId,
                        updatedAt,
                    ]
                );
                taskTotal += 1;
            }

            const ownerName = USERS.find((u) => u.key === b.owner).name;
            const acts = [
                { action: "board.created", message: `${ownerName} created the board` },
                { action: "task.created", message: `${ownerName} added "${b.tasks[0]}"` },
                { action: "task.moved", message: `${USERS.find((u) => u.key === memberKeys[1] || u.key === b.owner)?.name || ownerName} moved "${b.tasks[Math.min(3, b.tasks.length - 1)]}" to Done` },
            ];
            for (let ai = 0; ai < acts.length; ai++) {
                await c.query(
                    `INSERT INTO activities (board_id, user_id, action, message, created_at)
                    VALUES ($1, $2, $3, $4, now() - ($5 || ' hours')::interval)`,
                    [boardId, ownerId, acts[ai].action, acts[ai].message, (ai + 1) * 7]
                );
            }
        }

        return taskTotal;
    }).then((taskTotal) => {
        console.log("✓ Demo workspace seeded.");
        console.log(`   Users: ${USERS.length} Boards: ${BOARDS.length} Tasks: ${taskTotal}`);
        console.log("   Login: alex@timetoprogram.com / Test@1234"); 
        console.log("   (teammates share the same password)");
    });
};

run()
    .catch((err) => {
        console.error("X Seed failed:", err.message);
        process.exitCode = 1;
    })
    .finally(() => pool.end());