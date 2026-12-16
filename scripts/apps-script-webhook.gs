/**
 * ZeroWaste AI — Optional Google Apps Script Integration
 * Deploy as a Google Apps Script Web App (Execute as: Me, Access: Anyone with link)
 * Set Script Properties: ZEROWASTE_SECRET, ALERT_EMAIL, SPREADSHEET_ID
 * Then copy the Web App URL to server/.env -> APPS_SCRIPT_WEBHOOK_URL
 */

function doPost(e) {
  try {
    const props = PropertiesService.getScriptProperties();
    const expectedSecret = props.getProperty('ZEROWASTE_SECRET');
    const body = JSON.parse(e.postData.contents || '{}');

    if (expectedSecret && body.secret !== expectedSecret) {
      return ContentService.createTextOutput(
        JSON.stringify({ ok: false, error: 'Unauthorized' })
      ).setMimeType(ContentService.MimeType.JSON);
    }

    if (body.event === 'notification') {
      const recipient = props.getProperty('ALERT_EMAIL');
      if (recipient) {
        MailApp.sendEmail({
          to: recipient,
          subject: '[ZeroWaste AI] ' + (body.title || 'Operational Alert'),
          body: (body.message || '') + '\n\nOrganization: ' + (body.organizationId || '') + '\nTimestamp: ' + (body.timestamp || ''),
        });
      }
      return ContentService.createTextOutput(
        JSON.stringify({ ok: true, delivered: Boolean(recipient) })
      ).setMimeType(ContentService.MimeType.JSON);
    }

    if (body.event === 'sheets_export') {
      const sheetId = props.getProperty('SPREADSHEET_ID');
      if (!sheetId) {
        return ContentService.createTextOutput(
          JSON.stringify({ ok: false, error: 'SPREADSHEET_ID not configured' })
        ).setMimeType(ContentService.MimeType.JSON);
      }
      const ss = SpreadsheetApp.openById(sheetId);
      const sheet = ss.getSheetByName('ZeroWaste_Impact') || ss.insertSheet('ZeroWaste_Impact');
      if (sheet.getLastRow() === 0) {
        sheet.appendRow([
          'Timestamp',
          'Organization ID',
          'Total Prepared',
          'Total Sold',
          'Meals Redistributed',
          'Food Discarded',
          'Est Cost Savings',
        ]);
      }
      const outcomes = (body.payload && body.payload.actualRecordedOutcomes) || {};
      const savings = (body.payload && body.payload.estimatedSavings) || {};
      sheet.appendRow([
        body.timestamp || new Date().toISOString(),
        body.organizationId || '',
        outcomes.totalPrepared || 0,
        outcomes.totalSold || 0,
        outcomes.mealsRedistributed || 0,
        outcomes.foodDiscarded || 0,
        savings.estimatedIngredientCostSavings || 0,
      ]);
      return ContentService.createTextOutput(
        JSON.stringify({ ok: true, exported: true })
      ).setMimeType(ContentService.MimeType.JSON);
    }

    return ContentService.createTextOutput(
      JSON.stringify({ ok: false, error: 'Unknown event type' })
    ).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(
      JSON.stringify({ ok: false, error: String(err) })
    ).setMimeType(ContentService.MimeType.JSON);
  }
}
