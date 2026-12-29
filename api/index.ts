import { handle } from '../server/app.js'
import { connect } from '../server/db.js'

export default {
  fetch: (req: Request) => handle(req, connect()),
}
