const request = require("supertest");
const mongoose = require("mongoose");

jest.setTimeout(20000);

const { User, Course, Flashcard } = require("../src/models");
const { createAccessToken } = require("../src/auth/security");
const vectorStore = require("../src/services/vectorStore");
const llmService = require("../src/services/llmService");

const oid = () => new mongoose.Types.ObjectId();

describe("POST /flashcards/generate", () => {
  const me = { _id: oid(), email: "me@example.com" };
  const auth = { Authorization: `Bearer ${createAccessToken({ sub: me._id.toString() })}` };
  const courseId = oid();

  afterEach(() => jest.restoreAllMocks());

  test("new cards are due for review straight away", async () => {
    jest.spyOn(User, "findById").mockResolvedValue(me);
    jest.spyOn(Course, "findOne").mockResolvedValue({ _id: courseId, userId: me._id });
    jest.spyOn(vectorStore, "search").mockResolvedValue([]);
    jest.spyOn(llmService, "generateJson").mockResolvedValue({
      flashcards: [{ question: "What is a process?", answer: "A running program" }],
    });
    jest.spyOn(Flashcard, "insertMany").mockImplementation(async (docs) => docs.map((d) => new Flashcard(d)));

    const res = await request(require("../server"))
      .post("/api/v1/flashcards/generate")
      .set(auth)
      .send({ course_id: courseId });

    expect(res.status).toBe(200);
    expect(res.body.generated).toBe(1);
    expect(new Date(res.body.flashcards[0].next_review).getTime()).toBeLessThanOrEqual(Date.now());
  });
});
