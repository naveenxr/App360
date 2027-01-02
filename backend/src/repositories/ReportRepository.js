const BaseRepository = require('./BaseRepository');
const { Report, ReportCounter } = require('../models/Report');

class ReportRepository extends BaseRepository {
  constructor() {
    super(Report);
  }

  /**
   * Atomically generates a unique, sequential report ID per type:
   * - BUG -> APP-BUG-001
   * - FEATURE_SUGGESTION -> APP-FEAT-001
   */
  async generateNextReportId(reportType) {
    const prefix = reportType === 'BUG' ? 'APP-BUG' : 'APP-FEAT';
    const counterDoc = await ReportCounter.findByIdAndUpdate(
      prefix,
      { $inc: { seq: 1 } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    const candidate = `${prefix}-${String(counterDoc.seq).padStart(3, '0')}`;
    const collision = await this.model.exists({ reportId: candidate });
    if (!collision) {
      return candidate;
    }

    // Fallback in case manual seed or test inserted higher sequence
    const latest = await this.model
      .find({ reportId: { $regex: `^${prefix}-\\d+$` } })
      .sort({ createdAt: -1 })
      .limit(1)
      .select('reportId')
      .lean();

    let nextNum = counterDoc.seq + 1;
    if (latest[0]?.reportId) {
      const parsed = parseInt(latest[0].reportId.split('-').pop(), 10);
      if (Number.isFinite(parsed) && parsed >= nextNum) {
        nextNum = parsed + 1;
      }
    }

    await ReportCounter.findByIdAndUpdate(prefix, { $max: { seq: nextNum } }, { upsert: true });
    return `${prefix}-${String(nextNum).padStart(3, '0')}`;
  }

  async findByReportId(reportId) {
    return await this.model
      .findOne({ reportId: String(reportId || '').toUpperCase().trim() })
      .exec();
  }

  async findUserReports(reporterId, filter = {}, options = {}) {
    const { page = 1, limit = 20, sort = { createdAt: -1 } } = options;
    const skip = (page - 1) * limit;
    const queryFilter = {
      ...filter,
      reporterId
    };

    const [reports, total] = await Promise.all([
      this.model
        .find(queryFilter)
        .select('-adminNotes')
        .sort(sort)
        .skip(skip)
        .limit(limit),
      this.model.countDocuments(queryFilter)
    ]);

    return {
      reports,
      total,
      page,
      totalPages: Math.max(1, Math.ceil(total / limit))
    };
  }

  async findAdminReports(filter = {}, options = {}) {
    const { page = 1, limit = 20, sort = { createdAt: -1 } } = options;
    const skip = (page - 1) * limit;

    const [reports, total] = await Promise.all([
      this.model
        .find(filter)
        .sort(sort)
        .skip(skip)
        .limit(limit),
      this.model.countDocuments(filter)
    ]);

    return {
      reports,
      total,
      page,
      totalPages: Math.max(1, Math.ceil(total / limit))
    };
  }

  async getAdminSummaryCounts() {
    const [total, bugs, suggestions, submitted, underReview, inProgress, resolved, rejected] =
      await Promise.all([
        this.model.countDocuments({}),
        this.model.countDocuments({ reportType: 'BUG' }),
        this.model.countDocuments({ reportType: 'FEATURE_SUGGESTION' }),
        this.model.countDocuments({ status: 'SUBMITTED' }),
        this.model.countDocuments({ status: 'UNDER_REVIEW' }),
        this.model.countDocuments({ status: 'IN_PROGRESS' }),
        this.model.countDocuments({ status: 'RESOLVED' }),
        this.model.countDocuments({ status: 'REJECTED' })
      ]);

    return {
      all: total,
      bugs,
      suggestions,
      pendingReview: submitted + underReview,
      submitted,
      underReview,
      inProgress,
      resolved,
      rejected
    };
  }
}

module.exports = new ReportRepository();
