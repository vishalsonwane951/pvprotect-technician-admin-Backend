// controllers/assignController.js
import { v4 as uuidv4 } from 'uuid';
import {
  createDraftReport,
  getDraftReport,
  updateDraftReport,
  getDraftsByTechnicianId,
  listReports,
} from '../services/Dynamoservice.js';

const DEFAULT_STAGES = ['assigned', 'draft', 'approved'];
const KNOWN_STAGES = new Set(['assigned', 'draft', 'approved', 'submitted', 'pending_review', 'finalized']);

// ─── POST /api/assign ─────────────────────────────────────────────────────────
export async function assignReportHandler(req, res) {
  try {
    const {
      clientName,
      phoneNumber,
      address,
      siteLocation,
      technicianId,
      technicianName,
      assignDate,
    } = req.body;

    if (!clientName || !technicianId || !assignDate) {
      return res.status(400).json({
        error: 'clientName, technicianId, and assignDate are required',
      });
    }

    const reportId = uuidv4();

    const draft = await createDraftReport(reportId, {
      clientName,
      phoneNumber: phoneNumber ?? '',
      address: address ?? '',
      siteLocation: siteLocation ?? '',
      technicianId,
      technicianName: technicianName ?? '',
      assignDate,
      stage: 'assigned',
    });

    res.status(201).json({ success: true, reportId, draft });
  } catch (err) {
    console.error('assign error:', err);
    res.status(500).json({ error: 'Failed to assign report', details: err.message });
  }
}

// ─── GET /api/assign/all ──────────────────────────────────────────────────────
export async function getAllAssignedHandler(req, res) {
  try {
    const limit = parseInt(req.query.limit) || 200;

    const rawStages = req.query.stages;
    const stages = rawStages
      ? String(rawStages).split(',').map(s => s.trim()).filter(Boolean)
      : DEFAULT_STAGES;

    const validStages = stages.filter(s => KNOWN_STAGES.has(s));

    if (validStages.length === 0) {
      return res.status(400).json({
        error: 'No valid stages provided. Allowed values: assigned, draft, approved, submitted, pending_review, finalized',
      });
    }

    const drafts = await listReports(validStages, limit);
    res.json(drafts);
  } catch (err) {
    console.error('getAllDrafts error:', err);
    res.status(500).json({ error: 'Failed to fetch all drafts', details: err.message });
  }
}

// ─── PATCH /api/assign/:reportId/submit ──────────────────────────────────────
export async function submitDraftHandler(req, res) {
  try {
    const { reportId } = req.params;
    const existing = await getDraftReport(reportId);
    if (!existing) return res.status(404).json({ error: 'Draft not found' });

    const updated = await updateDraftReport(reportId, {
      ...existing,
      stage: 'pending_review',
      submittedAt: new Date().toISOString(),
    });

    res.json({ success: true, item: updated });
  } catch (err) {
    console.error('draft submit error:', err);
    res.status(500).json({ error: 'Failed to submit draft', details: err.message });
  }
}

// ─── GET /api/assign/technician-all/:technicianId ────────────────────────────
export async function getTechnicianReportsHandler(req, res) {
  try {
    const { technicianId } = req.params;

    if (!technicianId) {
      return res.status(400).json({ error: 'technicianId is required' });
    }

    const reports = await getDraftsByTechnicianId(technicianId);

    const mapped = reports.map(r => ({
      reportId: r.reportId,
      reportNumber: r.projectInfo?.reportNumber || r.reportNumber || null,
      clientName: r.projectInfo?.clientName || r.clientName || null,
      plantName: r.plantName || null,
      projectInfo: r.projectInfo || null,
      stage: r.stage || 'assigned',
      status: mapStageToStatus(r.stage),
      approvedBy: r.approvalInfo?.approvedBy || r.approvedBy || null,
      approvedAt: r.approvalInfo?.approvedAt || r.approvedAt || null,
      pdfUrl: r.pdfUrl || null,
      updatedAt: r.updatedAt || null,
      createdAt: r.createdAt || null,
    }));

    return res.json({ success: true, data: mapped });
  } catch (err) {
    console.error('technician-all error:', err);
    res.status(500).json({ error: 'Failed to fetch reports', details: err.message });
  }
}

// ─── GET /api/assign/:reportId ────────────────────────────────────────────────
export async function getDraftReportHandler(req, res) {
  try {
    const draft = await getDraftReport(req.params.reportId);
    if (!draft) return res.status(404).json({ error: 'Draft not found' });
    res.json(draft);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch draft', details: err.message });
  }
}

// ─── GET /api/debug/scan ──────────────────────────────────────────────────────
export async function debugScanHandler(req, res) {
  try {
    const { getClient } = await import('../services/Dynamoservice.js');
    const { ScanCommand } = await import('@aws-sdk/lib-dynamodb');

    const TABLE = process.env.DYNAMODB_TABLE_NAME || 'solar_audit_reports_draft';
    const result = await getClient().send(new ScanCommand({ TableName: TABLE }));

    res.status(200).json({
      count: result.Count,
      scannedCount: result.ScannedCount,
      hasMore: !!result.LastEvaluatedKey,
      sample: (result.Items ?? []).slice(0, 10).map(item => ({
        reportId: item.reportId,
        sk: item.sk,
        stage: item.stage,
        clientName: item.clientName,
        updatedAt: item.updatedAt,
        _keys: Object.keys(item),
      })),
      firstItem: result.Items?.[0] ?? null,
    });
  } catch (err) {
    res.status(500).json({ error: err.message, stack: err.stack });
  }
}

// ─── Helper ───────────────────────────────────────────────────────────────────
function mapStageToStatus(stage) {
  switch (stage) {
    case 'approved': return 'approved';
    case 'assigned': return 'assigned';
    case 'draft':
    case 'pending_review':
    case 'submitted':
    default: return 'submitted';
  }
}