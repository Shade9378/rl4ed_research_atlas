import re
import sys

if sys.platform == "emscripten":
    from array import array
    from math import sumprod

    def passage_score(blob, vector):
        values = array("f", blob)
        n = len(vector)
        return max(sumprod(values[i : i + n], vector) for i in range(0, len(values), n))
else:

    def passage_score(blob, vector):
        import numpy as np

        passages = np.frombuffer(blob, np.float32).reshape(-1, len(vector))
        return float((passages @ vector).max())


ARCHIVED = {"coverage", "reference", "era"}
RRF_K = 60


def keyword_rank(connection, query):
    tokens = re.findall(r"\w+", query)[:32]
    if not tokens:
        return []
    expression = " OR ".join(f'"{token}"*' for token in tokens)
    return [
        row[0]
        for row in connection.execute(
            "select id from ft where ft match ? order by bm25(ft,0,4,1) limit 100",
            (expression,),
        )
    ]


def semantic_rank(connection, vector, eligible):
    scores = {}
    for key, blob in connection.execute(
        "select id,vector from records where vector is not null"
    ):
        if key in eligible:
            score = passage_score(blob, vector)
            if score > 0.24:
                scores[key] = score
    return sorted(scores, key=scores.get, reverse=True)[:30]


def fuse(ranks, eligible, allowed=None):
    scores = dict.fromkeys((key for key in allowed or [] if key in eligible), 0.0)
    for rank in ranks:
        for position, key in enumerate(rank, start=1):
            if key in eligible:
                scores[key] = scores.get(key, 0) + 1 / (RRF_K + position)
    return sorted(scores, key=scores.get, reverse=True)


def result_ids(records, ranked, eligible, structured):
    ids = {}
    for key in ranked:
        record = records[key]
        if record["kind"] != "relationship":
            ids[key] = None
        elif not structured:
            for endpoint in (record["origin"], record["target"]):
                if endpoint in eligible:
                    ids[endpoint] = None
    return list(ids)
