import { randomUUID } from "node:crypto";
import type { DocumentData, Query } from "firebase-admin/firestore";
import { getFirestoreAdmin } from "@/lib/firebase/server";

export interface DbError {
  message: string;
}

export interface DbResult<T = unknown> {
  data: T;
  error: DbError | null;
}

type OpKind = "select" | "insert" | "upsert" | "update" | "delete";

type FilterSpec =
  | { kind: "eq"; column: string; value: unknown }
  | { kind: "in"; column: string; values: unknown[] };

interface OrderSpec {
  column: string;
  ascending: boolean;
}

const COLLECTION_DEFAULTS: Record<string, () => Record<string, unknown>> = {
  courtyards: () => ({
    is_demo: false,
    demo_session_id: null,
  }),
  members: () => ({
    speaker_gender: "Female",
    role: "member",
    phone: null,
  }),
  notes: () => ({
    duration_seconds: null,
    original_audio_path: null,
    input_mode: "voice",
    stt_request_id: null,
  }),
  note_renditions: () => ({
    tts_audio_path: null,
    tts_content_type: "audio/mpeg",
  }),
  threads: () => ({
    note_id: null,
    person_member_id: null,
    stated_date: null,
    status: "open",
    prism_urgency_prob: null,
    prism_score: null,
    prism_scored_at: null,
    resolution_note: null,
    closed_at: null,
  }),
  call_briefs: () => ({
    things_to_ask: [],
  }),
  documents: () => ({
    storage_path: null,
    status: "pending",
    extracted_json: null,
    readback_text: null,
    readback_audio_path: null,
    shared_thread_id: null,
  }),
  call_recaps: () => ({
    member_id: null,
    target_member_id: null,
    corrections: [],
    applied_updates: {},
  }),
};

function sanitizeForFirestore(value: unknown): unknown {
  if (value === undefined) return null;
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeForFirestore(item));
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) {
        out[k] = sanitizeForFirestore(v);
      }
    }
    return out;
  }
  return value;
}

function resolveConflictDocId(
  table: string,
  row: Record<string, unknown>,
  onConflict?: string
): string | null {
  if (!onConflict) return null;
  const cols = onConflict
    .split(",")
    .map((c) => c.trim())
    .filter(Boolean);
  if (cols.length === 0) return null;
  const parts = cols.map((col) => String(row[col] ?? "").trim());
  if (parts.some((p) => !p)) return null;
  return `${table}__${parts.join("__")}`.replaceAll("/", "_");
}

function compareValues(a: unknown, b: unknown): number {
  if (a === b) return 0;
  if (a === null || a === undefined) return -1;
  if (b === null || b === undefined) return 1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b));
}

function matchesFilters(row: Record<string, unknown>, filters: FilterSpec[]): boolean {
  for (const f of filters) {
    const val = row[f.column];
    if (f.kind === "eq") {
      if (val !== f.value) return false;
    } else if (f.kind === "in") {
      if (!f.values.includes(val)) return false;
    }
  }
  return true;
}

function projectRow(
  row: Record<string, unknown>,
  columns?: string
): Record<string, unknown> {
  if (!columns || columns.trim() === "*") return row;
  const cols = columns
    .split(",")
    .map((c) => c.trim())
    .filter(Boolean);
  if (cols.length === 0) return row;
  const projected: Record<string, unknown> = {};
  for (const col of cols) {
    projected[col] = row[col] ?? null;
  }
  return projected;
}

export class FirestoreQueryBuilder<
  Row extends object = Record<string, unknown>,
  T = Row[]
> implements PromiseLike<DbResult<T>>
{
  private op: OpKind = "select";
  private selectColumns: string | undefined;
  private returnAfterMutation = false;
  private payload: unknown;
  private onConflict: string | undefined;
  private filters: FilterSpec[] = [];
  private orderSpec: OrderSpec | null = null;
  private limitCount: number | null = null;
  private cardinality: "many" | "single" | "maybeSingle" = "many";

  constructor(private readonly table: string) {}

  select(columns = "*"): this {
    this.selectColumns = columns;
    if (this.op !== "select") {
      this.returnAfterMutation = true;
    }
    return this;
  }

  insert(rows: Partial<Row> | Array<Partial<Row>>): this {
    this.op = "insert";
    this.payload = rows;
    return this;
  }

  upsert(
    rows: Partial<Row> | Array<Partial<Row>>,
    options?: { onConflict?: string }
  ): this {
    this.op = "upsert";
    this.payload = rows;
    this.onConflict = options?.onConflict;
    return this;
  }

  update(patch: Partial<Row>): this {
    this.op = "update";
    this.payload = patch;
    return this;
  }

  delete(): this {
    this.op = "delete";
    return this;
  }

  eq(column: string, value: unknown): this {
    this.filters.push({ kind: "eq", column, value });
    return this;
  }

  in(column: string, values: unknown[]): this {
    this.filters.push({ kind: "in", column, values });
    return this;
  }

  order(column: string, options?: { ascending?: boolean }): this {
    this.orderSpec = {
      column,
      ascending: options?.ascending ?? true,
    };
    return this;
  }

  limit(count: number): this {
    this.limitCount = count;
    return this;
  }

  single(): FirestoreQueryBuilder<Row, Row> {
    this.cardinality = "single";
    return this as unknown as FirestoreQueryBuilder<Row, Row>;
  }

  maybeSingle(): FirestoreQueryBuilder<Row, Row | null> {
    this.cardinality = "maybeSingle";
    return this as unknown as FirestoreQueryBuilder<Row, Row | null>;
  }

  then<TResult1 = DbResult<T>, TResult2 = never>(
    onfulfilled?:
      | ((value: DbResult<T>) => TResult1 | PromiseLike<TResult1>)
      | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected);
  }

  private async fetchMatchingDocs(): Promise<
    Array<{ docId: string; data: Record<string, unknown> }>
  > {
    const db = getFirestoreAdmin();
    const colRef = db.collection(this.table);

    // Direct O(1) fetch when querying by primary id
    const idFilter = this.filters.find(
      (f): f is Extract<FilterSpec, { kind: "eq" }> =>
        f.kind === "eq" && f.column === "id"
    );
    if (idFilter && typeof idFilter.value === "string" && idFilter.value) {
      const snap = await colRef.doc(idFilter.value).get();
      if (!snap.exists) return [];
      const row = { id: snap.id, ...(snap.data() as Record<string, unknown>) };
      return matchesFilters(row, this.filters)
        ? [{ docId: snap.id, data: row }]
        : [];
    }

    // Empty .in(..., []) short-circuits with zero reads
    const emptyIn = this.filters.find(
      (f) => f.kind === "in" && f.values.length === 0
    );
    if (emptyIn) return [];

    // Use AT MOST one equality filter in Firestore so zero manual composite indexes are required;
    // evaluate remaining filters & sorting cleanly in memory.
    const firstEq = this.filters.find(
      (f): f is Extract<FilterSpec, { kind: "eq" }> => f.kind === "eq"
    );
    const firstIn = !firstEq
      ? this.filters.find(
          (f): f is Extract<FilterSpec, { kind: "in" }> =>
            f.kind === "in" && f.values.length <= 30
        )
      : undefined;

    let query: Query<DocumentData> = colRef;
    if (firstEq) {
      query = query.where(firstEq.column, "==", firstEq.value);
    } else if (firstIn) {
      query = query.where(firstIn.column, "in", firstIn.values);
    }

    const snap = await query.get();
    const matched = snap.docs
      .map((d): { docId: string; data: Record<string, unknown> } => ({
        docId: d.id,
        data: { id: d.id, ...(d.data() as Record<string, unknown>) },
      }))
      .filter((entry) => matchesFilters(entry.data, this.filters));

    if (this.orderSpec) {
      const { column, ascending } = this.orderSpec;
      matched.sort((a, b) => {
        const cmp = compareValues(a.data[column], b.data[column]);
        return ascending ? cmp : -cmp;
      });
    }

    if (typeof this.limitCount === "number" && this.limitCount >= 0) {
      return matched.slice(0, this.limitCount);
    }

    return matched;
  }

  private formatOutput(rows: Array<Record<string, unknown>>): DbResult<T> {
    const projected = rows.map((r) => projectRow(r, this.selectColumns));

    if (this.cardinality === "single") {
      if (projected.length === 0) {
        return {
          data: null as T,
          error: { message: `No matching record found in ${this.table}.` },
        };
      }
      return { data: projected[0] as T, error: null };
    }

    if (this.cardinality === "maybeSingle") {
      return { data: (projected[0] ?? null) as T, error: null };
    }

    return { data: projected as T, error: null };
  }

  private async execute(): Promise<DbResult<T>> {
    try {
      const db = getFirestoreAdmin();
      const colRef = db.collection(this.table);
      const defaultsFactory = COLLECTION_DEFAULTS[this.table] ?? (() => ({}));

      if (this.op === "select") {
        const docs = await this.fetchMatchingDocs();
        return this.formatOutput(docs.map((d) => d.data));
      }

      if (this.op === "insert" || this.op === "upsert") {
        const inputList = Array.isArray(this.payload)
          ? (this.payload as Array<Record<string, unknown>>)
          : [this.payload as Record<string, unknown>];

        if (inputList.length === 0) {
          return this.formatOutput([]);
        }

        const nowIso = new Date().toISOString();
        const savedRows: Array<Record<string, unknown>> = [];

        // Firestore WriteBatch supports up to 500 writes per batch
        for (let i = 0; i < inputList.length; i += 450) {
          const chunk = inputList.slice(i, i + 450);
          const batch = db.batch();

          for (const rawItem of chunk) {
            const deterministicId =
              this.op === "upsert"
                ? resolveConflictDocId(this.table, rawItem, this.onConflict)
                : null;
            const docId =
              (typeof rawItem.id === "string" && rawItem.id) ||
              deterministicId ||
              randomUUID();

            const docData = sanitizeForFirestore({
              ...defaultsFactory(),
              created_at:
                typeof rawItem.created_at === "string"
                  ? rawItem.created_at
                  : nowIso,
              ...rawItem,
              id: docId,
            }) as Record<string, unknown>;

            batch.set(colRef.doc(docId), docData, {
              merge: this.op === "upsert",
            });
            savedRows.push(docData);
          }

          await batch.commit();
        }

        if (!this.returnAfterMutation && this.cardinality === "many") {
          return { data: null as T, error: null };
        }
        return this.formatOutput(savedRows);
      }

      if (this.op === "update") {
        const patch = sanitizeForFirestore(
          this.payload as Record<string, unknown>
        ) as Record<string, unknown>;
        const matches = await this.fetchMatchingDocs();

        for (let i = 0; i < matches.length; i += 450) {
          const chunk = matches.slice(i, i + 450);
          const batch = db.batch();
          for (const entry of chunk) {
            batch.set(colRef.doc(entry.docId), patch, { merge: true });
          }
          await batch.commit();
        }

        const updatedRows = matches.map((m) => ({ ...m.data, ...patch }));
        if (!this.returnAfterMutation && this.cardinality === "many") {
          return { data: null as T, error: null };
        }
        return this.formatOutput(updatedRows);
      }

      // op === "delete"
      const matches = await this.fetchMatchingDocs();
      for (let i = 0; i < matches.length; i += 450) {
        const chunk = matches.slice(i, i + 450);
        const batch = db.batch();
        for (const entry of chunk) {
          batch.delete(colRef.doc(entry.docId));
        }
        await batch.commit();
      }

      if (!this.returnAfterMutation && this.cardinality === "many") {
        return { data: null as T, error: null };
      }
      return this.formatOutput(matches.map((m) => m.data));
    } catch (err) {
      return {
        data: null as T,
        error: {
          message:
            err instanceof Error ? err.message : "Firestore operation failed.",
        },
      };
    }
  }
}

export interface FirestoreDbClient {
  from: <Row extends object = Record<string, unknown>>(
    table: string
  ) => FirestoreQueryBuilder<Row, Row[]>;
}

export function getFirestoreDbClient(): FirestoreDbClient {
  // Touch Firestore lazily inside builder execution, or validate config eagerly here
  getFirestoreAdmin();
  return {
    from: <Row extends object = Record<string, unknown>>(table: string) =>
      new FirestoreQueryBuilder<Row, Row[]>(table),
  };
}
