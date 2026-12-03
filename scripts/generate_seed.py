#!/usr/bin/env python3
"""Génère supabase/seed.sql à partir de courses.json et assessments.json.

Usage (depuis la racine du dépôt) :
    python3 scripts/generate_seed.py

Le script est idempotent : les identifiants (tests, questions) sont dérivés de
façon déterministe du contenu source, et chaque INSERT utilise ON CONFLICT ...
DO UPDATE. Relancer le seed met donc à jour les données sans créer de doublons.
"""
from __future__ import annotations

import json
import re
import unicodedata
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
NAMESPACE = uuid.UUID("6f1c2b8e-2d4a-4c1e-9a0b-c0de71a00001")  # espace Codevia

STATUS = {
    "Disponible": "disponible",
    "En préparation": "en_preparation",
    "À développer": "a_developper",
    "Version indépendante à préparer": "version_independante",
}


def slug(text: str) -> str:
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def q(value) -> str:
    """Littéral SQL."""
    if value is None or value == "":
        return "null"
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, int):
        return str(value)
    if isinstance(value, list):
        return "array[" + ", ".join(q(v) for v in value) + "]::text[]" if value else "'{}'::text[]"
    return "'" + str(value).replace("'", "''") + "'"


def main() -> None:
    courses = json.loads((ROOT / "courses.json").read_text(encoding="utf-8"))
    banks = json.loads((ROOT / "assessments.json").read_text(encoding="utf-8"))
    ids = {c["id"] for c in courses}

    out: list[str] = [
        "-- Fichier généré par scripts/generate_seed.py : ne pas modifier à la main.",
        "-- Source : courses.json et assessments.json.",
        "begin;",
        "",
        "-- Formations",
    ]

    for pos, c in enumerate(courses):
        status = STATUS.get(c["status"])
        if status is None:
            raise SystemExit(f"Statut inconnu pour {c['id']} : {c['status']!r}")
        out.append(
            "insert into public.courses (id, title, category, icon, description, meta, topics, url, status, position) values ("
            + ", ".join([
                q(c["id"]), q(c["title"]), q(c["category"]), q(c["icon"]),
                q(c.get("description", "")) if c.get("description") else "''",
                q(c.get("meta")), q(c.get("topics", [])), q(c.get("url")),
                q(status) + "::public.course_status", str(pos),
            ])
            + ") on conflict (id) do update set title = excluded.title, category = excluded.category, "
            "icon = excluded.icon, description = excluded.description, meta = excluded.meta, "
            "topics = excluded.topics, url = excluded.url, status = excluded.status, position = excluded.position;"
        )

    for course_id, questions in banks.items():
        if course_id not in ids:
            raise SystemExit(f"assessments.json : formation inconnue {course_id!r}")
        out += ["", f"-- Test de positionnement : {course_id}"]

        topics: list[str] = []
        for item in questions:
            if item["topic"] not in topics:
                topics.append(item["topic"])
        for pos, topic in enumerate(topics):
            comp_id = f"{course_id}.{slug(topic)}"
            out.append(
                f"insert into public.competencies (id, course_id, title, position) values ("
                f"{q(comp_id)}, {q(course_id)}, {q(topic)}, {pos}) "
                "on conflict (id) do update set title = excluded.title, position = excluded.position;"
            )

        assessment_id = uuid.uuid5(NAMESPACE, f"assessment:{course_id}:positionnement")
        title = next(c["title"] for c in courses if c["id"] == course_id)
        out.append(
            f"insert into public.assessments (id, course_id, kind, title) values ("
            f"'{assessment_id}', {q(course_id)}, 'positionnement', {q('Positionnement — ' + title)}) "
            "on conflict (id) do update set title = excluded.title;"
        )

        for pos, item in enumerate(questions):
            options = item["options"]
            correct = item["correct"]
            if not (isinstance(correct, int) and 0 <= correct < len(options)):
                raise SystemExit(f"{course_id} question {pos + 1} : indice de réponse invalide")
            qid = uuid.uuid5(NAMESPACE, f"question:{course_id}:{item['question']}")
            comp_id = f"{course_id}.{slug(item['topic'])}"
            out.append(
                "insert into public.questions (id, competency_id, prompt, options, link, status, validated_at) values ("
                f"'{qid}', {q(comp_id)}, {q(item['question'])}, {q(options)}, {q(item.get('link'))}, "
                "'validee', now()) on conflict (id) do update set competency_id = excluded.competency_id, "
                "prompt = excluded.prompt, options = excluded.options, link = excluded.link;"
            )
            out.append(
                "insert into public.question_keys (question_id, correct_index, explanation) values ("
                f"'{qid}', {correct}, {q(item.get('explanation', '')) if item.get('explanation') else chr(39) * 2}) "
                "on conflict (question_id) do update set correct_index = excluded.correct_index, "
                "explanation = excluded.explanation;"
            )
            out.append(
                "insert into public.assessment_questions (assessment_id, question_id, position) values ("
                f"'{assessment_id}', '{qid}', {pos}) "
                "on conflict (assessment_id, question_id) do update set position = excluded.position;"
            )

    out += ["", "commit;", ""]
    target = ROOT / "supabase" / "seed.sql"
    target.write_text("\n".join(out), encoding="utf-8")
    n_questions = sum(len(v) for v in banks.values())
    print(f"{target.relative_to(ROOT)} : {len(courses)} formations, {len(banks)} tests, {n_questions} questions")


if __name__ == "__main__":
    main()
