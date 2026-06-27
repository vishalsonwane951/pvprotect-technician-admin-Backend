import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  PutCommand,
  GetCommand,
  QueryCommand,
  DeleteCommand,
  ScanCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';

const TABLE = process.env.DYNAMODB_TABLE_NAME || 'solar_audit_reports_draft';
const APPROVED_TABLE = process.env.DYNAMODB_APPROVED_TABLE_NAME || 'audit_report_approved';

let _docClient = null;

function getClient() {
  if (_docClient) return _docClient;

  const accessKeyId = process.env.AWS_ACCESS_KEY_ID;
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;
  const region = process.env.AWS_REGION || 'ap-south-1';

  if (!accessKeyId || !secretAccessKey) {
    throw new Error(
      `AWS credentials missing at runtime.\n` +
      `  AWS_ACCESS_KEY_ID: ${accessKeyId ? '✅' : '❌ MISSING'}\n` +
      `  AWS_SECRET_ACCESS_KEY: ${secretAccessKey ? '✅' : '❌ MISSING'}`
    );
  }

  const client = new DynamoDBClient({
    region,
    credentials: { accessKeyId, secretAccessKey },
  });

  _docClient = DynamoDBDocumentClient.from(client, {
    marshallOptions: { removeUndefinedValues: true },
  });

  console.log(`✅ DynamoDB client created — region: ${region}, table: ${TABLE}`);
  return _docClient;
}

export async function createDraftReport(reportId, fields) {
  const now = new Date().toISOString();
  const item = {
    reportId,
    sk: 'REPORT',
    createdAt: now,
    updatedAt: now,
    ...fields,
  };

  await getClient().send(new PutCommand({ TableName: TABLE, Item: item }));
  return item;
}

export async function getDraftReport(reportId) {
  const result = await getClient().send(
    new GetCommand({ TableName: TABLE, Key: { reportId, sk: 'REPORT' } })
  );
  return result.Item ?? null;
}

export async function updateDraftReport(reportId, fields) {
  const now = new Date().toISOString();

  const { reportId: _r, sk: _sk, ...rest } = fields;
  rest.updatedAt = now;

  const ExpressionAttributeNames = {};
  const ExpressionAttributeValues = {};
  const setParts = [];

  for (const [k, v] of Object.entries(rest)) {
    const nameKey = `#${k}`;
    const valueKey = `:${k}`;
    ExpressionAttributeNames[nameKey] = k;
    ExpressionAttributeValues[valueKey] = v;
    setParts.push(`${nameKey} = ${valueKey}`);
  }

  const result = await getClient().send(
    new UpdateCommand({
      TableName: TABLE,
      Key: { reportId, sk: 'REPORT' },
      UpdateExpression: `SET ${setParts.join(', ')}`,
      ExpressionAttributeNames,
      ExpressionAttributeValues,
      ReturnValues: 'ALL_NEW',
    })
  );

  return result.Attributes;
}

export async function getDraftsByTechnicianId(technicianId) {
  const collected = [];
  let lastKey = undefined;

  do {
    const result = await getClient().send(
      new ScanCommand({
        TableName: TABLE,
        FilterExpression: 'sk = :sk AND technicianId = :tid',
        ExpressionAttributeValues: { ':sk': 'REPORT', ':tid': technicianId },
        ...(lastKey ? { ExclusiveStartKey: lastKey } : {}),
      })
    );

    for (const item of (result.Items ?? [])) {
      if (!item.stage) item.stage = 'assigned';
      collected.push(item);
    }

    lastKey = result.LastEvaluatedKey;
  } while (lastKey);

  return collected.sort(
    (a, b) =>
      new Date(b.updatedAt ?? b.createdAt ?? 0) -
      new Date(a.updatedAt ?? a.createdAt ?? 0)
  );
}

export async function saveSection(reportId, sectionIndex, sectionData) {
  const item = {
    reportId,
    sk: `SECTION#${sectionIndex}`,
    sectionIndex,
    data: sectionData,
    savedAt: new Date().toISOString(),
  };
  await getClient().send(new PutCommand({ TableName: TABLE, Item: item }));
  return item;
}

export async function saveReport(reportId, reportData) {
  const item = {
    ...reportData,
    reportId,
    sk: 'REPORT',
    updatedAt: new Date().toISOString(),
    createdAt: reportData?.createdAt || new Date().toISOString(),
  };
  await getClient().send(new PutCommand({ TableName: TABLE, Item: item }));
  return item;
}

export async function getReport(reportId) {
  const result = await getClient().send(
    new GetCommand({ TableName: TABLE, Key: { reportId, sk: 'REPORT' } })
  );
  return result.Item || null;
}

export async function getApprovedReport(reportId) {
  const item = await getReport(reportId);
  if (!item) return null;
  if (item.stage !== 'approved') {
    throw new Error(`Report ${reportId} is not approved (current stage: ${item.stage})`);
  }
  return item;
}

export async function getSections(reportId) {
  const result = await getClient().send(
    new QueryCommand({
      TableName: TABLE,
      KeyConditionExpression: 'reportId = :id AND begins_with(sk, :prefix)',
      ExpressionAttributeValues: { ':id': reportId, ':prefix': 'SECTION#' },
    })
  );
  return result.Items || [];
}

export async function listReports(stages = null, limit = 200) {
  const collected = [];
  let lastKey = undefined;

  do {
    const params = {
      TableName: TABLE,
      FilterExpression: 'sk = :sk',
      ExpressionAttributeValues: { ':sk': 'REPORT' },
      ...(lastKey ? { ExclusiveStartKey: lastKey } : {}),
    };

    const result = await getClient().send(new ScanCommand(params));

    for (const item of (result.Items ?? [])) {
      if (!item.stage) item.stage = 'assigned'; // normalise missing stage
      if (stages && !stages.includes(item.stage)) continue;
      collected.push(item);
      if (collected.length >= limit) break;
    }

    lastKey = result.LastEvaluatedKey;
  } while (lastKey && collected.length < limit);

  return collected.sort(
    (a, b) =>
      new Date(b.updatedAt ?? b.createdAt ?? 0) -
      new Date(a.updatedAt ?? a.createdAt ?? 0)
  );
}

export async function listDraftReports() {
  return listReports(['draft', 'submitted', 'pending_review', 'assigned']);
}

export async function listApprovedReports() {
  return listReports(['approved']);
}


export async function getAllDrafts(limit = 200) {
  return listReports(null, limit);
}

async function updateReportStage(reportId, stage, extraFields = {}) {
  const ExpressionAttributeNames = { '#stage': 'stage', '#updatedAt': 'updatedAt' };
  const ExpressionAttributeValues = {
    ':stage': stage,
    ':updatedAt': new Date().toISOString(),
  };

  const extraClauses = Object.entries(extraFields).map(([k, v]) => {
    ExpressionAttributeNames[`#${k}`] = k;
    ExpressionAttributeValues[`:${k}`] = v;
    return `#${k} = :${k}`;
  });

  const setClause = ['#stage = :stage', '#updatedAt = :updatedAt', ...extraClauses].join(', ');

  await getClient().send(
    new UpdateCommand({
      TableName: TABLE,
      Key: { reportId, sk: 'REPORT' },
      UpdateExpression: `SET ${setClause}`,
      ExpressionAttributeNames,
      ExpressionAttributeValues,
    })
  );
}

export async function submitForReview(reportId) {
  await updateReportStage(reportId, 'pending_review');
}

export async function approveReport(reportId, approvedBy) {
  await updateReportStage(reportId, 'approved', {
    approvalInfo: {
      approvedBy,
      approvedAt: new Date().toISOString(),
    },
  });
}

export async function rejectReport(reportId, rejectionReason) {
  await updateReportStage(reportId, 'draft', {
    approvalInfo: { rejectionReason },
  });
}

export async function finalizeReport(reportId, reportData) {
  return saveReport(reportId, {
    ...reportData,
    stage: 'approved',
    savedAt: new Date().toISOString(),
  });
}

export async function patchReport(reportId, fields) {
  if (!fields || Object.keys(fields).length === 0) return;

  const ExpressionAttributeNames = { '#updatedAt': 'updatedAt' };
  const ExpressionAttributeValues = { ':updatedAt': new Date().toISOString() };
  const setClauses = ['#updatedAt = :updatedAt'];

  Object.entries(fields).forEach(([k, v]) => {
    ExpressionAttributeNames[`#${k}`] = k;
    ExpressionAttributeValues[`:${k}`] = v;
    setClauses.push(`#${k} = :${k}`);
  });

  await getClient().send(
    new UpdateCommand({
      TableName: TABLE,
      Key: { reportId, sk: 'REPORT' },
      UpdateExpression: `SET ${setClauses.join(', ')}`,
      ExpressionAttributeNames,
      ExpressionAttributeValues,
    })
  );
}

export async function deleteReport(reportId) {
  await getClient().send(
    new DeleteCommand({ TableName: TABLE, Key: { reportId, sk: 'REPORT' } })
  );
  const sections = await getSections(reportId);
  for (const section of sections) {
    await getClient().send(
      new DeleteCommand({ TableName: TABLE, Key: { reportId, sk: section.sk } })
    );
  }
}

export async function saveApprovedRecord(reportId, {
  reportNumber,
  clientName,
  approvedBy,
  approvedAt,
  pdfUrl,
  pdfKey,
}) {
  const item = {
    reportId,
    sk: 'APPROVED',
    reportNumber: reportNumber || reportId,
    clientName: clientName || '',
    approvedBy,
    approvedAt,
    pdfUrl,
    pdfKey,
    savedAt: new Date().toISOString(),
  };
  await getClient().send(
    new PutCommand({ TableName: APPROVED_TABLE, Item: item })
  );
  return item;
}

export async function listApprovedRecords(limit = 100) {
  const result = await getClient().send(
    new ScanCommand({
      TableName: APPROVED_TABLE,
      FilterExpression: 'sk = :sk',
      ExpressionAttributeValues: { ':sk': 'APPROVED' },
      Limit: limit,
    })
  );
  return (result.Items || []).sort(
    (a, b) => new Date(b.approvedAt) - new Date(a.approvedAt)
  );
}

export async function getApprovedRecord(reportId) {
  const result = await getClient().send(
    new GetCommand({ TableName: APPROVED_TABLE, Key: { reportId, sk: 'APPROVED' } })
  );
  return result.Item || null;
}

export async function getReportsByTechnicianId(technicianId, limit = 50) {
  const result = await getClient().send(new QueryCommand({
    TableName: TABLE,
    IndexName: 'technicianId-index',
    KeyConditionExpression: 'technicianId = :tid',
    ExpressionAttributeValues: { ':tid': technicianId },
    Limit: limit,
    ScanIndexForward: false,
  }));
  return result.Items ?? [];
}

export async function getClientByName(clientName) {
  // If clientName is your PK; otherwise use a GSI or scan+filter
  const result = await docClient.send(new GetCommand({
    TableName: CLIENTS_TABLE,
    Key: { clientName },
  }));
  return result.Item ?? null;
}

export async function listClients() {
  const result = await getClient().send(
    new ScanCommand({ TableName: process.env.DYNAMODB_CLIENTS_TABLE || 'solar_audit_clients' })
  );
  return result.Items ?? [];
}

export async function listTechnicians() {
  const result = await getClient().send(
    new ScanCommand({ TableName: process.env.DYNAMODB_TECHNICIANS_TABLE || 'solar_audit_technicians' })
  );
  return result.Items ?? [];
}