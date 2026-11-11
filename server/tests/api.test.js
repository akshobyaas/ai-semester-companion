const request = require("supertest");
const mongoose = require("mongoose");

// Cold-start module loading (OpenAI client, mongoose, the agent registry)
// can exceed Jest's 5s default on a slow machine.
jest.setTimeout(20000);

/**
 * API health and auth tests. The User model is mocked, so no database is
 * needed and every assertion is a real pass/fail signal.
 */

const { User } = require("../src/models");

describe("API health and auth", () => {
  let originalFindOne, originalCreate;

  beforeEach(() => {
    originalFindOne = User.findOne;
    originalCreate = User.create;
  });

  afterEach(() => {
    User.findOne = originalFindOne;
    User.create = originalCreate;
  });

  test("health check", async () => {
    const app = require("../server");
    const res = await request(app).get("/api/health");

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("healthy");
    expect(res.body.app).toBe("AI Semester Companion");
  });

  test("register a new user succeeds", async () => {
    User.findOne = async () => null;
    User.create = async (data) => ({
      _id: new mongoose.Types.ObjectId(),
      email: data.email,
      fullName: data.fullName,
      role: "student",
      isActive: true,
      createdAt: new Date(),
    });

    const app = require("../server");
    const res = await request(app).post("/api/v1/auth/register").send({
      email: "test@example.com",
      password: "testpassword123",
      full_name: "Test User",
    });

    expect(res.status).toBe(201);
    expect(res.body.email).toBe("test@example.com");
  });

  test("login with invalid credentials returns 401", async () => {
    User.findOne = async () => null;

    const app = require("../server");
    const res = await request(app).post("/api/v1/auth/login").send({
      email: "nonexistent@example.com",
      password: "wrongpassword",
    });

    expect(res.status).toBe(401);
  });

  test("protected route without auth returns 401", async () => {
    const app = require("../server");
    const res = await request(app).get("/api/v1/ingestion/courses");

    expect(res.status).toBe(401);
  });
});

describe("adaptive recommendation is scoped to its course", () => {
  const { Course, Unit, Topic, QuizAttempt, UserProgress } = require("../src/models");
  const { createAccessToken } = require("../src/auth/security");

  const me = { _id: new mongoose.Types.ObjectId(), email: "me@example.com" };
  const courseA = new mongoose.Types.ObjectId();
  const courseB = new mongoose.Types.ObjectId();
  // Course A has a 95% attempt; course B has none.
  const attempts = [
    { userId: me._id, courseId: courseA, percentage: 95, weakAreas: [], completedAt: new Date() },
  ];
  const saved = {};

  beforeEach(() => {
    saved.userFindById = User.findById;
    saved.courseFindOne = Course.findOne;
    saved.unitFind = Unit.find;
    saved.topicFind = Topic.find;
    saved.attemptFind = QuizAttempt.find;
    saved.progressFind = UserProgress.find;

    User.findById = async () => me;
    Course.findOne = async () => ({ _id: courseB, userId: me._id });
    Unit.find = () => ({ distinct: async () => [] });
    Topic.find = () => ({ distinct: async () => [] });
    UserProgress.find = async () => [];
    // Behaves like Mongo: only returns attempts matching the query's filter.
    QuizAttempt.find = (filter) => {
      let rows = attempts.filter(
        (a) =>
          String(a.userId) === String(filter.userId) &&
          (!filter.courseId || String(a.courseId) === String(filter.courseId))
      );
      const chain = { sort: () => chain, limit: () => chain, then: (res, rej) => Promise.resolve(rows).then(res, rej) };
      return chain;
    };
  });

  afterEach(() => {
    User.findById = saved.userFindById;
    Course.findOne = saved.courseFindOne;
    Unit.find = saved.unitFind;
    Topic.find = saved.topicFind;
    QuizAttempt.find = saved.attemptFind;
    UserProgress.find = saved.progressFind;
  });

  test("an attempt in course A does not affect /recommend for course B", async () => {
    const app = require("../server");
    const token = createAccessToken({ sub: me._id.toString() });
    const res = await request(app)
      .get(`/api/v1/adaptive/recommend/${courseB}`)
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.stats.last_score).toBe(0);
    expect(res.body.stats.average_score).toBe(0);
  });
});
