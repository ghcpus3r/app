import { supabase } from './supabaseClient';

export async function signUp(email: string, password: string, isAdmin: boolean = false) {
  try {
    // Validation des entrées
    if (!email.match(/^[\w-\.]+@([\w-]+\.)+[\w-]{2,4}$/)) {
      throw new Error('Format d\'email invalide');
    }
    if (password.length < 6) {
      throw new Error('Le mot de passe doit contenir au moins 6 caractères');
    }

    const role = isAdmin ? 'admin' : 'teacher';
    
    // First sign up the user with Supabase Auth
    const { data: authData, error: signUpError } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/login`,
        data: {
          role: role
        }
      }
    });

    if (signUpError) {
      if (signUpError.message.includes('User already registered')) {
        throw new Error('Un utilisateur avec cet email existe déjà');
      }
      if (signUpError.message.includes('Database error')) {
        throw new Error('Erreur de base de données lors de la création du compte');
      }
      console.error('Erreur d\'inscription:', signUpError);
      throw new Error(`Échec de l\'inscription: ${signUpError.message}`);
    }

    if (!authData.user) {
      throw new Error('Aucune donnée utilisateur retournée lors de l\'inscription');
    }

    // Sign in immediately after signup to get an authenticated session
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email,
      password
    });

    if (signInError) {
      console.error('Erreur de connexion après inscription:', signInError);
      throw new Error(`Échec de la connexion après inscription: ${signInError.message}`);
    }

    // Now create the profile with an authenticated session
    const { error: profileError } = await supabase
      .from('profiles')
      .insert({
        id: authData.user.id,
        email: email,
        role: role
      });

    if (profileError) {
      console.error('Erreur de création du profil:', profileError);
      // Don't try to delete the user - let them retry profile creation on next login
      throw new Error(`Échec de la création du profil: ${profileError.message}`);
    }

    return authData;
  } catch (error) {
    console.error('Erreur d\'inscription:', error);
    throw error;
  }
}

export async function signIn(email: string, password: string) {
  try {
    if (!email.match(/^[\w-\.]+@([\w-]+\.)+[\w-]{2,4}$/)) {
      throw new Error('Format d\'email invalide');
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password
    });

    if (error) {
      if (error.message.includes('Invalid login credentials')) {
        throw new Error('Identifiants invalides');
      }
      console.error('Erreur de connexion:', error);
      throw new Error(`Échec de la connexion: ${error.message}`);
    }

    return data;
  } catch (error) {
    console.error('Erreur de connexion:', error);
    throw error;
  }
}

export async function signOut() {
  try {
    const { error } = await supabase.auth.signOut();
    if (error) {
      console.error('Erreur de déconnexion:', error);
      throw new Error(`Échec de la déconnexion: ${error.message}`);
    }
  } catch (error) {
    console.error('Erreur de déconnexion:', error);
    throw error;
  }
}

export async function getCurrentSession() {
  try {
    const { data: { session }, error } = await supabase.auth.getSession();
    if (error) {
      console.error('Erreur de session:', error);
      throw new Error(`Échec de la récupération de la session: ${error.message}`);
    }
    return session;
  } catch (error) {
    console.error('Erreur de session:', error);
    throw error;
  }
}

export async function isAdmin(): Promise<boolean> {
  try {
    const session = await getCurrentSession();
    if (!session?.user?.id) return false;
    const { data: profile, error } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', session.user.id)
      .single();
    if (error) throw error;
    console.log('Profile role:', profile?.role); // Débogage
    return profile?.role === 'admin';
  } catch (error) {
    console.error('Erreur de vérification admin:', error);
    return false;
  }
}