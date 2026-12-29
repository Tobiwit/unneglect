import { handleSchedule } from '@vercel/schedules'
import { connect } from '../server/db.js'
import { remind } from '../server/remind.js'

// Private function: only Vercel's scheduler can invoke it (see vercel.json).
export const POST = handleSchedule(async () => {
  console.log(`sent ${await remind(connect())} reminder(s)`)
})
