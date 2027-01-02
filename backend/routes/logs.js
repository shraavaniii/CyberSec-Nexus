import express from "express"
import db from "../db.js"
import axios from "axios"

const router = express.Router()

// Point this to your local Python Deep Learning Microservice URL
const DL_SERVICE_URL = process.env.DL_SERVICE_URL || 'http://127.0.0.1:8000'

const detectKnownAttack = (logText) => {
  const text = String(logText).toLowerCase()

  const bruteForcePatterns = [
    /\b(failed|invalid|unsuccessful)\s+(login|authentication|password)\b/,
    /\b(login|authentication|password)\s+(failed|invalid|unsuccessful)\b/,
    /\b(authentication|login)\s+(failure|denied)\b/,
    /\btoo many (failed )?(login|authentication)\s+(attempts|requests)\b/,
    /\bmultiple (failed )?(login|authentication)\s+attempts\b/,
    /\b401\b.*\b(unauthorized|login|authentication)\b/,
    /\baccount locked\b/
  ]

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

  const xssPatterns = [
    /<\s*script\b/,
    /<\s*\/\s*script\b/,
    /\bjavascript\s*:/,
    /\bon(error|load|click|mouseover|focus)\s*=/,
    /\balert\s*\(/,
    /\bdocument\.cookie\b/,
    /\beval\s*\(/,
    /\binnerhtml\b/,
    /<\s*iframe\b/,
    /<\s*img\b[^>]*\bsrc\s*=/
  ]

  const directoryTraversalPatterns = [
    /\.\.[\\/]/,
    /%2e%2e(?:%2f|%5c|\/|\\)/,
    /\b(?:etc[\\/]+passwd|windows[\\/]+win\.ini|boot\.ini)\b/,
    /\b(?:file|path|page|template|view|download)\s*=.*(?:\.\.|%2e%2e)/,
    /\b(?:proc[\\/]+self[\\/]+environ|var[\\/]+log)\b/
  ]

  const portScanningPatterns = [
    /\bnmap\b/,
    /\b(?:port|syn|fin|xmas|null)\s+scan\b/,
    /\bport(?:scan|sweep)\b/,
    /\b(?:masscan|zmap)\b/,
    /\b(?:tcp|udp)\s+(?:connect|port)\s+scan\b/,
    /\bscan(?:ning)?\s+(?:ports?|tcp|udp)\b/
  ]

  const privilegeEscalationPatterns = [
    /\bsudo\b/,
    /\bsu\s+-\s*(?:root|administrator)?\b/,
    /\bchmod\s+[+-]?[47]?[0-7]{3}\s/,
    /\bchmod\s+[+]?s\b/,
    /\bsetuid\b/,
    /\bsetgid\b/,
    /\brunas\b/,
    /\bwhoami\s*\/priv\b/,
    /\b(?:add|net)\s+(?:user|localgroup|group)\b.*\b(?:administrators|admin|root)\b/,
    /\bpowershell\b.*\b(?:bypass|executionpolicy|encodedcommand)\b/,
    /\buac\b.*\b(?:bypass|disabled)\b/
  ]

  const suspiciousOutboundPatterns = [
    /\boutbound\s+(?:connection|traffic|request|data)\b/,
    /\begress\s+(?:traffic|connection|request|data)\b/,
    /\b(?:curl|wget)\b.*https?:\/\/(?:\d{1,3}\.){3}\d{1,3}/,
    /\b(?:curl|wget)\b.*https?:\/\/(?:[a-z0-9-]+\.)+[a-z]{2,}/,
    /\bpowershell\b.*\b(?:downloadstring|downloadfile|invoke-webrequest|iwr)\b/,
    /\bcertutil\b.*\b(?:urlcache|split)\b/,
    /\b(?:nc|netcat)\b.*\b(?:-e|--exec)\b/,
    /\bbash\b.*\/dev\/tcp\//,
    /\b(?:dns|http|https)\s+(?:beacon|callback|tunnel)\b/,
    /\b(?:c2|command-and-control)\s+(?:connection|traffic|callback)\b/
  ]

  if (sqlInjectionPatterns.some(pattern => pattern.test(text))) {
    return "SQL Injection"
  }
  if (bruteForcePatterns.some(pattern => pattern.test(text))) {
    return "Brute Force"
  }
  if (xssPatterns.some(pattern => pattern.test(text))) {
    return "XSS"
  }
  if (directoryTraversalPatterns.some(pattern => pattern.test(text))) {
    return "Directory Traversal"
  }
  if (portScanningPatterns.some(pattern => pattern.test(text))) {
    return "Port Scanning"
  }
  if (privilegeEscalationPatterns.some(pattern => pattern.test(text))) {
    return "Privilege Escalation"
  }
  if (suspiciousOutboundPatterns.some(pattern => pattern.test(text))) {
    return "Suspicious Outbound Traffic"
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
    let dlAvailable = false
    let usedSignatureFallback = false

    // 1. EXECUTE DEEP LEARNING MODEL PREDICTION (Python TensorFlow Service)
    try {
      const dlResponse = await axios.post(`${DL_SERVICE_URL}/predict/deep-learning`, {
        log_line: logLine
      })
      deepLearningClassification = dlResponse.data.deep_learning_classification
      confidenceScore = dlResponse.data.confidence_score
      latencyMs = dlResponse.data.latency_ms
      dlAvailable = true
    } catch (aiErr) {
      console.error("TensorFlow Microservice unreachable. Falling back to basic monitoring...", aiErr.message)
    }

    if (signatureClassification !== "Normal Traffic") {
      deepLearningClassification = signatureClassification
      confidenceScore = 95.00
      latencyMs = 0
      usedSignatureFallback = true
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
    const engine = usedSignatureFallback
      ? (dlAvailable ? "TensorFlow + Signature fallback" : "Signature fallback")
      : (dlAvailable ? "TensorFlow Keras DNN Architecture" : "Signature fallback")

    res.json({
      success: true,
      engine,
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
