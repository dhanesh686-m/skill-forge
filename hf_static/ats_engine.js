/* Zero-API Semantic ATS Matcher, Skill Extractor & CV Tailoring Engine */
const TECH_SKILLS = [
  "python", "c", "c++", "c++20", "qt", "qml", "qt6", "yocto", "linux", "embedded linux",
  "raspberry pi", "rk3568", "rockchip", "can-fd", "can", "esp32", "arduino", "firmware",
  "device drivers", "nmap", "burp suite", "metasploit", "nikto", "scapy", "bleak",
  "kali linux", "penetration testing", "owasp", "active directory", "rbac", "aes-256", "rsa",
  "docker", "jenkins", "ci/cd", "git", "flask", "fastapi", "node.js", "express", "mongodb",
  "sqlite", "postgresql", "pytorch", "onnx", "opencv", "mediapipe", "yolov8", "sumo",
  "reinforcement learning", "three.js", "webrtc", "html", "css", "javascript", "typescript",
  "react", "rest api", "websockets", "bash", "zoho crm", "firebase", "hugging face"
];

const STOPWORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "are", "you", "your", "will",
  "have", "has", "not", "all", "can", "our", "into", "using", "work", "experience", "years"
]);

function tokenize(text) {
  return (text || "")
    .toLowerCase()
    .replace(/[^a-z0-9+#.\-\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOPWORDS.has(w));
}

export function extractSkills(text) {
  const lower = (text || "").toLowerCase();
  return TECH_SKILLS.filter((skill) => {
    const escaped = skill.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, "i").test(lower);
  });
}

export function cosineSimilarity(textA, textB) {
  const tokA = tokenize(textA);
  const tokB = tokenize(textB);
  if (!tokA.length || !tokB.length) return 0;

  const freqA = new Map();
  const freqB = new Map();
  for (const w of tokA) freqA.set(w, (freqA.get(w) || 0) + 1);
  for (const w of tokB) freqB.set(w, (freqB.get(w) || 0) + 1);

  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (const [w, c] of freqA.entries()) {
    normA += c * c;
    if (freqB.has(w)) dot += c * freqB.get(w);
  }
  for (const c of freqB.values()) normB += c * c;
  return normA && normB ? dot / (Math.sqrt(normA) * Math.sqrt(normB)) : 0;
}

export function analyzeMatch(cvText, jdText) {
  const jdSkills = extractSkills(jdText);
  const cvSkillsSet = new Set(extractSkills(cvText));
  const matched = jdSkills.filter((s) => cvSkillsSet.has(s));
  const missing = jdSkills.filter((s) => !cvSkillsSet.has(s));

  const skillRatio = jdSkills.length ? matched.length / jdSkills.length : 0.5;
  const cos = cosineSimilarity(cvText, jdText);
  const score = Math.round(Math.min(99, Math.max(12, (skillRatio * 0.68 + cos * 0.32) * 100)));

  const topMatched = matched.slice(0, 5).join(", ") || "core engineering fundamentals";
  const topMissing = missing.slice(0, 3).join(", ");
  const tailoredObjective =
    `Results-driven engineer experienced in ${topMatched}, delivering production-grade, security-hardened systems.` +
    (topMissing ? ` Actively expanding applied capabilities in ${topMissing} to accelerate team delivery.` : "");

  return {
    score,
    cosinePct: Math.round(cos * 100),
    jdSkills,
    matched,
    missing,
    tailoredObjective,
  };
}

export function generateInterviewQuestions(jdText) {
  const skills = extractSkills(jdText);
  const bank = {
    "yocto": "How do you minimize a custom Yocto Linux image footprint and cut boot time for embedded hardware?",
    "qt": "In Qt 6 / QML + C++20, how do you expose live C++ telemetry models to QML without blocking the UI thread?",
    "can-fd": "How does CAN-FD improve throughput over classic CAN, and how do you validate frame integrity on the bus?",
    "penetration testing": "Walk through your 3-stage reconnaissance-to-exploitation workflow and how you prioritize OWASP findings.",
    "nmap": "Which Nmap scan flags do you use for stealthy service/OS enumeration vs. fast CI vulnerability checks?",
    "python": "How do you structure async WebSockets and CPU-bound ONNX inference in FastAPI without blocking the event loop?",
    "docker": "How do you keep Docker images slim and avoid leaking secrets during multi-stage builds?",
  };

  const questions = [];
  for (const s of skills) {
    if (bank[s] && !questions.includes(bank[s])) questions.push(bank[s]);
  }
  if (questions.length < 3) {
    questions.push(
      "Describe a production bug or security vulnerability you diagnosed and how you verified the fix.",
      "How do you design role-based access control (RBAC) so unauthorized actions are blocked at both UI and API layers?",
      "Tell me about a project where you optimized latency or memory footprint under strict hardware limits."
    );
  }
  return questions.slice(0, 4);
}
