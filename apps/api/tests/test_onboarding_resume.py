"""Use case: Proves onboarding questions can be skipped, paused and resumed server-side.

What it does: Covers profile drafts with a resume point, lenient skip that never blocks,
stale-tab skips, and partly answered file-meaning drafts that reopen with their answers.
"""

from test_understanding import confirm, context
from test_workspace_integration import dataset, identity, upload, workspace


def put(env, headers, **body):
    return env.client.put("/me/profile", headers=headers, json=body)


def test_profile_draft_saves_partial_answers_and_resumes(integration):
    env = integration
    owner, _ = identity(env, "resume-owner@example.test")
    draft = put(
        env,
        owner,
        expected_version=0,
        preferred_name="Hadi",
        answers={"role": "Analyst"},
        status="in_progress",
        resume_at="industry",
    )
    assert draft.status_code == 200, draft.text
    reopened = env.client.get("/me/profile", headers=owner).json()
    assert reopened["status"] == "pending" and reopened["resume_at"] == "industry"
    assert reopened["answers"] == {"role": "Analyst"} and reopened["preferred_name"] == "Hadi"
    bad = put(env, owner, expected_version=1, status="in_progress", resume_at="nope")
    assert bad.status_code == 422 and bad.json()["error"]["code"] == "invalid_profile"
    done = put(
        env,
        owner,
        expected_version=1,
        preferred_name="Hadi",
        answers={"role": "Analyst", "industry": "Retail"},
    ).json()
    assert done["status"] == "completed" and done["resume_at"] is None


def test_skip_never_blocks_even_with_bad_answers_or_a_stale_tab(integration):
    env = integration
    owner, _ = identity(env, "skip-owner@example.test")
    put(
        env,
        owner,
        expected_version=0,
        answers={"role": "Analyst"},
        status="in_progress",
        resume_at="industry",
    )
    skipped = put(
        env,
        owner,
        expected_version=0,
        preferred_name="Ha\x01di",
        answers={"role": "Not a listed role", "unknown": 1, "industry": "Retail"},
        status="skipped",
    )
    assert skipped.status_code == 200, skipped.text
    body = skipped.json()
    assert body["status"] == "skipped" and body["version"] == 2
    assert body["answers"] == {"role": "Analyst", "industry": "Retail"}
    stale = put(env, owner, expected_version=0, status="skipped")
    assert stale.status_code == 200 and stale.json()["version"] == 2
    conflict = put(env, owner, expected_version=0, answers={"role": "Analyst"})
    assert conflict.status_code == 409


def test_partly_answered_file_questions_save_as_draft_and_reopen(integration):
    env = integration
    owner, _ = identity(env, "file-questions@example.test")
    wid = workspace(env, owner)
    did = dataset(env, owner, wid)
    content = b"city,amount\nKarachi,0.10\nLahore,7.75\n"
    uid = upload(env, owner, wid, did, content, "cities.csv", "text/csv").json()["id"]
    root = f"/workspaces/{wid}/datasets/{did}/uploads/{uid}"
    current = context(env, owner, root)
    current["definition"]["columns"][0]["meaning"] = "Shop city"
    saved = confirm(env, owner, root, current, state="needs_review")
    assert saved.status_code == 201, saved.text
    reopened = context(env, owner, root)
    assert reopened["state"] == "needs_review" and reopened["version"] == 1
    assert reopened["definition"]["columns"][0]["meaning"] == "Shop city"
