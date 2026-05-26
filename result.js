export default function handler(req, res) {
  res.status(200).json({
    segments: [
      { id: "1", startSec: 12, endSec: 48, speaker: "Evaluator", text: "Please walk me through your project contribution and the key modules you worked on." },
      { id: "2", startSec: 49, endSec: 110, speaker: "Candidate", text: "I worked on role administration and user provisioning." }
    ]
  });
}
