# Module 6 Course Catalog API

Run `npm install` and `npm start` on Node.js 24. The server defaults to port 3000 and creates a local SQLite database seeded with the project's starter courses.

For a persistent deployment, create a Free Render Node web service. Use `npm install` as the build command and `npm start` as the start command. Set `MONGODB_URI` to a MongoDB connection string and `FRONTEND_ORIGINS` to a comma-separated list of the frontend origins. Optionally set `MONGODB_DATABASE` to choose a database name. Render supplies `PORT`. Use a dedicated classroom database containing sample data.

| Method | Route | Behavior |
| --- | --- | --- |
| GET | /api/courses | List courses |
| GET | /api/courses/:id | Read one course |
| POST | /api/courses | Create a course |
| PUT | /api/courses/:id | Replace course fields |
| DELETE | /api/courses/:id | Delete a course |

POST and PUT accept JSON with `number`, `name`, and `description`.
