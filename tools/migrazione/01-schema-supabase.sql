-- Spotted Bologna - schema Supabase (9 tabelle dei contenuti pubblici)
-- Da eseguire una sola volta nell'SQL Editor di Supabase (progetto dxbpmroreeqzxexhfllj).
--
-- Ogni riga tiene l'id originale di Firestore e tutti i campi nel jsonb "data".
-- La chiave segreta del Worker (service_role) legge e scrive senza RLS;
-- nessuna policy RLS vuol dire nessun accesso con le altre chiavi.

begin;

create table if not exists public.posts (
  id text primary key,
  data jsonb not null default '{}'::jsonb
);
create index if not exists posts_created_idx on public.posts ((data->>'createdAt') desc);
create index if not exists posts_status_idx on public.posts ((data->>'status'));
create index if not exists posts_author_idx on public.posts ((data->>'authorId'));
alter table public.posts enable row level security;

create table if not exists public.comments (
  id text primary key,
  data jsonb not null default '{}'::jsonb
);
create index if not exists comments_post_idx on public.comments ((data->>'postId'));
create index if not exists comments_created_idx on public.comments ((data->>'createdAt'));
create index if not exists comments_user_idx on public.comments ((data->>'userId'));
alter table public.comments enable row level security;

create table if not exists public.likes (
  id text primary key,
  data jsonb not null default '{}'::jsonb
);
create index if not exists likes_post_idx on public.likes ((data->>'postId'));
create index if not exists likes_user_idx on public.likes ((data->>'userId'));
alter table public.likes enable row level security;

create table if not exists public."postFollowers" (
  id text primary key,
  data jsonb not null default '{}'::jsonb
);
create index if not exists postfollowers_post_idx on public."postFollowers" ((data->>'postId'));
create index if not exists postfollowers_user_idx on public."postFollowers" ((data->>'userId'));
create index if not exists postfollowers_created_idx on public."postFollowers" ((data->>'createdAt'));
alter table public."postFollowers" enable row level security;

create table if not exists public.questions (
  id text primary key,
  data jsonb not null default '{}'::jsonb
);
create index if not exists questions_status_idx on public.questions ((data->>'status'));
create index if not exists questions_created_idx on public.questions ((data->>'createdAt'));
alter table public.questions enable row level security;

create table if not exists public.groups (
  id text primary key,
  data jsonb not null default '{}'::jsonb
);
create index if not exists groups_created_idx on public.groups ((data->>'createdAt'));
alter table public.groups enable row level security;

create table if not exists public.users (
  id text primary key,
  data jsonb not null default '{}'::jsonb
);
create index if not exists users_role_idx on public.users ((data->>'role'));
create index if not exists users_nickname_idx on public.users ((data->>'nickname'));
alter table public.users enable row level security;

create table if not exists public."bannedWords" (
  id text primary key,
  data jsonb not null default '{}'::jsonb
);
create index if not exists bannedwords_word_idx on public."bannedWords" ((data->>'word'));
alter table public."bannedWords" enable row level security;

create table if not exists public."serviceNotices" (
  id text primary key,
  data jsonb not null default '{}'::jsonb
);
create index if not exists servicenotices_created_idx on public."serviceNotices" ((data->>'createdAt') desc);
alter table public."serviceNotices" enable row level security;

grant usage on schema public to service_role;
grant select, insert, update, delete on
  public.posts,
  public.comments,
  public.likes,
  public."postFollowers",
  public.questions,
  public.groups,
  public.users,
  public."bannedWords",
  public."serviceNotices"
to service_role;

commit;
