// s3.js
// Handles saving AI chat transcripts to S3.
//
// IMPORTANT: Notice there is NO accessKeyId or secretAccessKey anywhere
// in this file. When this code runs on an EC2 instance that has an
// IAM Role attached (we set this up in the deployment guide), the AWS
// SDK automatically finds and uses temporary, auto-rotating credentials
// from that role. This is safer than pasting access keys into your code.

const { S3Client, PutObjectCommand } = require("@aws-sdk/client-s3");

const s3 = new S3Client({ region: process.env.AWS_REGION || "us-east-1" });

const BUCKET = process.env.S3_BUCKET_NAME;

/**
 * Saves one AI chat exchange (question + answer) as a JSON file in S3,
 * under a "transcripts/" folder, named with a timestamp so every file
 * is unique.
 */
async function saveTranscript(question, answer) {
  if (!BUCKET) {
    console.warn("S3_BUCKET_NAME not set — skipping transcript save.");
    return null;
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const key = `transcripts/${timestamp}.json`;

  const body = JSON.stringify(
    {
      timestamp: new Date().toISOString(),
      question,
      answer,
    },
    null,
    2
  );

  await s3.send(
    new PutObjectCommand({
      Bucket: BUCKET,
      Key: key,
      Body: body,
      ContentType: "application/json",
    })
  );

  return key;
}

module.exports = { saveTranscript };
