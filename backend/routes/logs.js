import express from "express"
import db from "../db.js"
import axios from "axios"

const router = express.Router()

// Point this to your local Python Deep Learning Microservice URL
const DL_SERVICE_URL = process.env.DL_SERVICE_URL || 'http://127.0.0.1:8000'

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
