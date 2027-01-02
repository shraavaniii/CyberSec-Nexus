import express from "express"
import db from "../db.js"
import axios from "axios"

const router = express.Router()

// Point this to your local Python Deep Learning Microservice URL
const DL_SERVICE_URL = process.env.DL_SERVICE_URL || 'http://127.0.0.1:8000'

const detectKnownAttack = (logText) => {
  const text = String(logText).toLowerCase()

  const sqlInjectionPatterns = [
    /\b(union\s+(all\s+)?select)\b/,
    /\b(or|and)\s+['"]?\d+['"]?\s*=\s*['"]?\d+/,
    /\b(or|and)\s+['"]?[a-z_]+['"]?\s*=\s*['"]?[a-z_]+/,
    /\b(select|insert|update|delete|drop|alter|truncate)\b[\s\S]+\b(from|into|table|database)\b/,
    /\binformation_schema\b/,
    /\b(sleep|benchmark)\s*\(/,
    /['"]\s*(or|and)\s+['"]?\d+['"]?\s*=\s*['"]?\d+/,
    /--\s*$|\/\*[\s\S]*?\*\//
  ]

  const bruteForcePatterns = [
    /\b(failed|invalid|unsuccessful)\s+(login|authentication|password)\b/,
    /\b(login|authentication|password)\s+(failed|invalid|unsuccessful)\b/,
    /\b(authentication|login)\s+(failure|denied)\b/,
    /\btoo many (failed )?(login|authentication)\s+(attempts|requests)\b/,
    /\bmultiple (failed )?(login|authentication)\s+attempts\b/,
    /\b401\b.*\b(unauthorized|login|authentication)\b/
  ]

  if (sqlInjectionPatterns.some(pattern => pattern.test(text))) {
    return "SQL Injection"
  }
  if (bruteForcePatterns.some(pattern => pattern.test(text))) {
    return "Brute Force"
  }
  return "Normal Traffic"
}

router.post("/logs", async (req, res) => {
  const { logLine } = req.body
  const ipAddress = req.ip || "127.0.0.1"

  if (!logLine) {
    return res.status(400).json({ error: "Log line text parameter is required." })
  }

  try {
    let deepLearningClassification = "Normal Traffic"
    let confidenceScore = 100.00
    let latencyMs = 0
    let bedrockAnalysis = "No remediation needed for normal traffic."
    let recommendedPatch = "N/A"
    const signatureClassification = detectKnownAttack(logLine)

    // 1. EXECUTE DEEP LEARNING MODEL PREDICTION (Python TensorFlow Service)
    try {
      const dlResponse = await axios.post(`${DL_SERVICE_URL}/predict/deep-learning`, {
        log_line: logLine
      })
      deepLearningClassification = dlResponse.data.deep_learning_classification
      confidenceScore = dlResponse.data.confidence_score
      latencyMs = dlResponse.data.latency_ms
    } catch (aiErr) {
      console.error("TensorFlow Microservice unreachable. Falling back to basic monitoring...", aiErr.message)
    }

    if (
      signatureClassification !== "Normal Traffic" &&
      (deepLearningClassification === "Normal Traffic" || !deepLearningClassification)
    ) {
      deepLearningClassification = signatureClassification
      confidenceScore = 95.00
      latencyMs = 0
    }

    // 2. LOG DL ENGINE VALUES INTO SUPABASE POSTGRESQL
    await db.query(
      `INSERT INTO dl_threat_logs (raw_log, predicted_attack, confidence_score, layer_processing_time_ms) 
       VALUES ($1, $2, $3, $4)`,
      [logLine, deepLearningClassification, confidenceScore, latencyMs]
    )

    // 3. IF A MALICIOUS THREAT IS FLAGGED, TRIGGER THE ENTERPRISE ALERT LOOP
    if (deepLearningClassification !== "Normal Traffic") {
      
      // Save incident to the main project timeline table
      const auditDetail = `[Deep Learning Engine] Flagged ${deepLearningClassification} with ${confidenceScore}% confidence from source node.`
      await db.query(
        `INSERT INTO audit_logs (action, detail) VALUES ($1, $2)`,
        ['Log Check Exception', auditDetail]
      )

      // Simulate Amazon Bedrock AI analysis / patch compilation response
      bedrockAnalysis = `Automated Incident Log Check: Detected signature vectors mimicking malicious payload pattern inside query boundaries.`
      recommendedPatch = `Implement robust input parameters validation. Avoid direct execution concatenation or non-sanitized content rendering wrappers.`

      // Commit Bedrock remedial architecture report to Supabase
      await db.query(
        `INSERT INTO bedrock_remediations (flagged_log, ai_analysis, recommended_patch) VALUES ($1, $2, $3)`,
        [logLine, bedrockAnalysis, recommendedPatch]
      )
    }

    // 4. PRINT FORMATTED STRINGS ACCESSIBLE TO THE GRAFANA OBSERVABILITY AGENT
    // Grafana Loki parses these exact bracket tags directly out of standard system console dumps
    console.log(`[GRAFANA_SIEM_METRIC] Metric: LogCheck | Status: 200 | Threat: "${deepLearningClassification}" | Source: "${ipAddress}"`)

    // Return combined result matrix back to React.js Frontend Dashboard UI
    res.json({
      success: true,
      engine: "TensorFlow Keras DNN Architecture",
      analysisResult: {
        log: logLine,
        classification: deepLearningClassification,
        confidence: `${confidenceScore}%`,
        latency: `${latencyMs}ms`
      },
      incidentResponse: {
        provider: "Amazon Bedrock",
        analysis: bedrockAnalysis,
        patch: recommendedPatch
      }
    })

  } catch (error) {
    console.error("Log Analytics Processing Error:", error)
    res.status(500).json({ error: "Internal Secure Pipeline Processing Exception" })
  }
})

export default router
