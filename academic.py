import json
import re
import unicodedata
from dataclasses import dataclass

FIELDS = {"title", "author", "abstract", "year", "theme", "venue"}
SYNTHESIS = {
    "technical",
    "history",
    "year",
    "problem",
    "direction",
    "projection",
}
ADVANCED = re.compile(r'["“”()*]|\b(?:AND|OR|NOT)\b|(?:^|\s)[a-zA-Z]+:(?!//)')
TOKEN = re.compile(r'"(?:[^"\\]|\\.)*"|[():]|[^\s()":]+|"')
YEAR = re.compile(r"(\d{4})(?:[-–](\d{4}))?")


@dataclass(frozen=True)
class Term:
    field: str
    text: str
    prefix: bool = False


class Parser:
    def __init__(self, text):
        self.tokens = TOKEN.findall(text.replace("“", '"').replace("”", '"'))
        if len(text) > 2048 or len(self.tokens) > 160:
            raise ValueError("Shorten the search expression.")
        self.i = 0

    def peek(self, offset=0):
        return (
            self.tokens[self.i + offset] if self.i + offset < len(self.tokens) else ""
        )

    def take(self):
        token = self.peek()
        self.i += 1
        return token

    def parse(self):
        tree = self.expression("")
        if self.peek():
            raise ValueError("Unexpected closing parenthesis.")
        return tree

    def expression(self, field):
        left = self.conjunction(field)
        while self.peek() == "OR":
            self.take()
            left = ("OR", left, self.conjunction(field))
        return left

    def conjunction(self, field):
        left = self.atom(field)
        while self.peek() not in ("", ")", "OR"):
            if self.peek() == "AND":
                self.take()
            left = ("AND", left, self.atom(field))
        return left

    def atom(self, field):
        token = self.take()
        if token in ("", ")", "AND", "OR", ":"):
            raise ValueError("Expected a term, quoted phrase or group.")
        if token == "NOT":
            return ("NOT", self.atom(field))
        if token == "(":
            expr = self.expression(field)
            if self.take() != ")":
                raise ValueError("Missing closing parenthesis.")
            return expr
        if self.peek() == ":":
            if token.lower() not in FIELDS:
                raise ValueError(f"Unknown search field: {token[:32]}")
            self.take()
            return self.atom(token.lower())
        if token == '"':
            raise ValueError("Missing closing quote.")
        quoted = token.startswith('"')
        if quoted:
            token = re.sub(r'\\(["\\])', r"\1", token[1:-1]).strip()
        prefix = not quoted and token.endswith("*")
        if prefix:
            token = token[:-1]
        if "*" in token or not re.search(r"[^\W_]", token):
            raise ValueError(
                "Use * only at the end of a word, for example personaliz*."
            )
        if field == "year":
            m = YEAR.fullmatch(token)
            if prefix or not m or (m[2] and m[2] < m[1]):
                raise ValueError(
                    "Use year:2020 or an ascending range like year:2020-2026."
                )
        return Term(field, token, prefix)


def fold(text):
    return " ".join(
        re.findall(
            r"[^\W_]+",
            "".join(
                ch
                for ch in unicodedata.normalize("NFKD", str(text).casefold())
                if not unicodedata.combining(ch)
            ),
        )
    )


def venue(record):
    explicit = record.get("venue") or record.get("journal") or record.get("booktitle")
    if explicit:
        return explicit
    citation = record.get("citation") or ""
    title = record["title"].rstrip(".")
    if not isinstance(citation, str) or not title:
        return ""
    _, found, tail = citation.partition(title + ". ")
    if not found:
        return ""
    return re.split(r"\s+,|\s+\.\s|;|\s+10\.\d{4,9}/", tail, maxsplit=1)[0]


def field_values(r, field):
    if field == "venue":
        value = venue(r)
    elif field == "author":
        value = r.get("authors") or r.get("author")
        if isinstance(value, str):
            return value.split(";")
    else:
        value = r.get(field)
    return value if isinstance(value, list) else [value or ""]


def evaluate(c, tree, synthesis=False):
    records = {k: json.loads(doc) for k, doc in c.execute("select id,doc from records")}
    ranks, terms = [], []
    prepared = {}

    def prepare(node, negative=False):
        if not isinstance(node, Term):
            for child in node[1:]:
                prepare(child, negative ^ (node[0] == "NOT"))
            return
        if node in prepared:
            return
        field = node.field
        if field in ("", "title"):
            phrase = (
                '"' + node.text.replace('"', '""') + '"' + ("*" if node.prefix else "")
            )
            query = ("title : " if field else "") + phrase
            ids = [
                row[0]
                for row in c.execute(
                    "select id from ft where ft match ? order by bm25(ft,0,4,1)",
                    (query,),
                )
            ]
            prepared[node] = set(ids)
            if not negative:
                ranks.append(ids)
                terms.append(node.text)
        elif field == "year":
            m = YEAR.fullmatch(node.text)
            prepared[node] = (int(m[1]), int(m[2] or m[1]))
        else:
            pattern = re.compile(
                r"\b" + re.escape(fold(node.text)) + ("" if node.prefix else r"\b")
            )
            if field == "theme":
                prepared[node] = {
                    k
                    for k, r in records.items()
                    if r["kind"] == "theme"
                    and (pattern.search(fold(r["title"])) or pattern.search(fold(k)))
                }
            else:
                prepared[node] = {
                    k
                    for k, r in records.items()
                    if any(pattern.search(fold(v)) for v in field_values(r, field))
                }

    prepare(tree)

    def matches(node, r, paper):
        value = prepared[node]
        if node.field == "year":
            year = r.get("year") or paper.get("year")
            return bool(year) and value[0] <= int(year) <= value[1]
        if node.field == "theme":
            return r["id"] in value or bool(
                value.intersection(r.get("themes", paper.get("themes", [])))
            )
        if synthesis and node.field in ("author", "abstract", "venue"):
            return r["id"] in value or paper.get("id") in value
        return r["id"] in value

    def contexts(node, record, sources, indices):
        if isinstance(node, Term):
            return {i for i in indices if matches(node, record, sources[i])}
        left = contexts(node[1], record, sources, indices)
        if node[0] == "NOT":
            return set() if left else indices
        if node[0] == "AND" and not left:
            return set()
        right = contexts(node[2], record, sources, indices)
        return left & right if node[0] == "AND" else left | right

    allowed = []
    for k, r in records.items():
        if synthesis and r["kind"] not in SYNTHESIS:
            continue
        sources = []
        if r["kind"] in SYNTHESIS:
            sources = [records[p] for p in r.get("supports", []) if p in records]
        if not sources:
            sources = [{}]
        if contexts(tree, r, sources, set(range(len(sources)))):
            allowed.append(k)
    return allowed, ranks, " ".join(terms)
