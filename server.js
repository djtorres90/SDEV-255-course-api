import express from 'express'
import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { courses } from './seed.js'

const uri = process.env.MONGODB_URI
const client = uri ? await (await import('mongodb')).MongoClient.connect(uri) : null
const database = client?.db(process.env.MONGODB_DATABASE || 'course_catalog')
const collection = database?.collection('courses')
const local = collection ? null : new DatabaseSync(process.env.DATABASE_PATH || 'courses.sqlite')
const starter = courses.map((course, index) => ({ ...course, _id: 'starter-' + (index + 1) }))

if (collection) {
  // A separate marker keeps deleted starter courses from returning on restart.
  const initialized = database.collection('settings')
  if (!await initialized.findOne({ _id: 'course-seed-v1' })) {
    await collection.bulkWrite(starter.map(course => ({
      updateOne: { filter: { _id: course._id }, update: { $setOnInsert: course }, upsert: true },
    })))
    await initialized.updateOne({ _id: 'course-seed-v1' }, { $set: { ready: true } }, { upsert: true })
  }
} else {
  local.exec('CREATE TABLE IF NOT EXISTS courses (_id TEXT PRIMARY KEY, number TEXT, name TEXT, description TEXT)')
  if (!local.prepare('PRAGMA user_version').get().user_version) {
    local.exec('BEGIN')
    const insert = local.prepare('INSERT INTO courses VALUES (?, ?, ?, ?)')
    for (const course of starter) insert.run(course._id, course.number, course.name, course.description)
    local.exec('PRAGMA user_version = 1; COMMIT')
  }
}

const app = express()
const allowed = new Set((process.env.FRONTEND_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173').split(',').map(value => value.trim()))
app.use((req, res, next) => {
  const origin = req.get('Origin')
  if (origin && !allowed.has(origin)) return res.status(403).json({ error: 'Origin is not allowed.' })
  res.vary('Origin')
  if (origin) res.set('Access-Control-Allow-Origin', origin)
  res.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS')
  res.set('Access-Control-Allow-Headers', 'Content-Type')
  if (req.method === 'OPTIONS') return res.sendStatus(204)
  next()
})
app.use(express.json({ limit: '16kb' }))

const courseFields = { number: 24, name: 120, description: 1000 }
app.use(['/api/courses', '/api/courses/:id'], (req, res, next) => {
  if (!['POST', 'PUT'].includes(req.method)) return next()
  req.course = {}
  for (const [field, max] of Object.entries(courseFields)) {
    const value = req.body?.[field]
    if (typeof value !== 'string' || !value.trim() || value.trim().length > max) {
      return res.status(400).json({ error: field + ' must contain 1 to ' + max + ' characters.' })
    }
    req.course[field] = value.trim()
  }
  next()
})

app.get('/', (_req, res) => res.json({ service: 'Course Catalog API', courses: '/api/courses' }))
app.get('/api/courses', async (_req, res) => {
  res.json(collection
    ? await collection.find().sort({ number: 1, _id: 1 }).toArray()
    : local.prepare('SELECT * FROM courses ORDER BY number, _id').all())
})
app.get('/api/courses/:id', async (req, res) => {
  const course = collection
    ? await collection.findOne({ _id: req.params.id })
    : local.prepare('SELECT * FROM courses WHERE _id = ?').get(req.params.id)
  if (!course) return res.status(404).json({ error: 'Course not found.' })
  res.json(course)
})
app.post('/api/courses', async (req, res) => {
  const course = { _id: randomUUID(), ...req.course }
  if (collection) await collection.insertOne(course)
  else local.prepare('INSERT INTO courses VALUES (?, ?, ?, ?)').run(course._id, course.number, course.name, course.description)
  res.location('/api/courses/' + course._id).status(201).json(course)
})
app.put('/api/courses/:id', async (req, res) => {
  const course = { _id: req.params.id, ...req.course }
  const found = collection
    ? (await collection.updateOne({ _id: course._id }, { $set: req.course })).matchedCount
    : local.prepare('UPDATE courses SET number = ?, name = ?, description = ? WHERE _id = ?')
      .run(course.number, course.name, course.description, course._id).changes
  if (!found) return res.status(404).json({ error: 'Course not found.' })
  res.json(course)
})
app.delete('/api/courses/:id', async (req, res) => {
  const removed = collection
    ? (await collection.deleteOne({ _id: req.params.id })).deletedCount
    : local.prepare('DELETE FROM courses WHERE _id = ?').run(req.params.id).changes
  if (!removed) return res.status(404).json({ error: 'Course not found.' })
  res.sendStatus(204)
})
app.use((_req, res) => res.status(404).json({ error: 'Route not found.' }))
app.use((error, _req, res, _next) => {
  const status = error.status >= 400 && error.status < 500 ? error.status : 500
  if (status === 500) console.error(error)
  res.status(status).json({ error: status === 500 ? 'The course service encountered an error.' : 'Invalid request body.' })
})

app.listen(Number(process.env.PORT || 3000), '0.0.0.0', () => console.log('Course API listening'))


