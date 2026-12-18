const { ObjectId } = require('mongodb');
const { getDb, getClient, logOp, metrics } = require('../config/db');

class StudentDAO {
  col() { return getDb().collection('api_students'); }

  validate(data, partial = false) {
    if (!partial || data.name !== undefined) {
      if (typeof data.name !== 'string' || data.name.trim().length < 2) throw new Error('name от 2 символов');
    }
    if (!partial || data.group_name !== undefined) {
      if (typeof data.group_name !== 'string' || !data.group_name) throw new Error('group_name обязателен');
    }
    if (!partial || data.course !== undefined) {
      if (!Number.isInteger(Number(data.course)) || data.course < 1 || data.course > 4) throw new Error('course 1..4');
    }
    if (data.grade !== undefined && data.grade !== null) {
      if (typeof Number(data.grade) !== 'number' || data.grade < 0 || data.grade > 5) throw new Error('grade 0..5');
    }
  }

  async create(data) {
    this.validate(data);
    const t0 = Date.now();
    const doc = { name: data.name.trim(), group_name: data.group_name, course: Number(data.course), grade: data.grade ?? null, created_at: new Date() };
    const r = await this.col().insertOne(doc);
    logOp('insertOne api_students', Date.now() - t0);
    return { _id: r.insertedId, ...doc };
  }

  async findById(id) {
    const t0 = Date.now();
    const doc = await this.col().findOne({ _id: new ObjectId(id) });
    logOp('findOne api_students', Date.now() - t0);
    return doc;
  }

  async findAll({ limit = 10, offset = 0, group_name } = {}) {
    const t0 = Date.now();
    const filter = group_name ? { group_name } : {};
    const total = await this.col().countDocuments(filter);
    const data = await this.col().find(filter).skip(offset).limit(limit).toArray();
    logOp('find api_students', Date.now() - t0);
    return { data, pagination: { total, limit, offset } };
  }

  async update(id, data) {
    this.validate(data, true);
    const t0 = Date.now();
    const r = await this.col().updateOne({ _id: new ObjectId(id) }, { $set: data });
    logOp('updateOne api_students', Date.now() - t0);
    return { matched: r.matchedCount, modified: r.modifiedCount };
  }

  async delete(id) {
    const t0 = Date.now();
    const r = await this.col().deleteOne({ _id: new ObjectId(id) });
    logOp('deleteOne api_students', Date.now() - t0);
    return { deleted: r.deletedCount };
  }

  async search(q) {
    const t0 = Date.now();
    const data = await this.col().find({ $text: { $search: q } }, { projection: { score: { $meta: 'textScore' } } }).sort({ score: { $meta: 'textScore' } }).toArray();
    logOp('text search api_students', Date.now() - t0);
    return { found: data.length, data };
  }

  async getStats() {
    const t0 = Date.now();
    const [sum] = await this.col().aggregate([{ $group: { _id: null, total: { $sum: 1 }, averageGrade: { $avg: '$grade' } } }]).toArray();
    const grp = await this.col().aggregate([{ $group: { _id: '$group_name', cnt: { $sum: 1 } } }]).toArray();
    logOp('aggregate stats', Date.now() - t0);
    return { total: sum ? sum.total : 0, averageGrade: sum && sum.averageGrade ? Number(sum.averageGrade.toFixed(2)) : 0, byGroup: Object.fromEntries(grp.map((g) => [g._id, g.cnt])) };
  }

  async batchCreate(items) {
    const session = getClient().startSession();
    try {
      session.startTransaction();
      console.log('[' + new Date().toISOString().slice(0, 19).replace('T', ' ') + '] [ББМО-01-23] BEGIN TRANSACTION');
      const t0 = Date.now();
      const docs = items.map((d) => { this.validate(d); return { name: d.name.trim(), group_name: d.group_name, course: Number(d.course), grade: d.grade ?? null, created_at: new Date() }; });
      const r = await this.col().insertMany(docs, { session });
      logOp('insertMany', Date.now() - t0);
      await session.commitTransaction();
      console.log('[' + new Date().toISOString().slice(0, 19).replace('T', ' ') + '] [ББМО-01-23] COMMIT');
      return { inserted: r.insertedCount, transaction: 'committed' };
    } catch (e) {
      await session.abortTransaction();
      metrics.errors++;
      throw e;
    } finally {
      await session.endSession();
    }
  }
}

module.exports = new StudentDAO();
