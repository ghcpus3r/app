-- Create appreciations table
CREATE TABLE IF NOT EXISTS public.appreciations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id),
  student_name text NOT NULL,
  provider text NOT NULL,
  appreciation text NOT NULL,
  timestamp timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- Create appreciation_sessions table
CREATE TABLE IF NOT EXISTS public.appreciation_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id),
  total_students integer NOT NULL,
  saved_appreciations integer NOT NULL,
  timestamp timestamptz NOT NULL,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- Enable Row Level Security
ALTER TABLE public.appreciations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.appreciation_sessions ENABLE ROW LEVEL SECURITY;

-- Policies for appreciations table
CREATE POLICY "Users can read their own appreciations"
  ON public.appreciations
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "Users can insert their own appreciations"
  ON public.appreciations
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

-- Policies for appreciation_sessions table
CREATE POLICY "Users can read their own sessions"
  ON public.appreciation_sessions
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "Users can insert their own sessions"
  ON public.appreciation_sessions
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());