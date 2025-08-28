import { Brain, Sparkles, FlaskConical, Cpu } from 'lucide-react';
import { supabase } from './supabaseClient';

export interface AIProvider {
  id: string;
  name: string;
  icon: typeof Brain | typeof Sparkles | typeof FlaskConical | typeof Cpu;
  free: boolean;
  enabled: boolean;
  description: string;
}

const getIconForProvider = (name: string): typeof Brain | typeof Sparkles | typeof FlaskConical | typeof Cpu => {
  if (name.toLowerCase().includes('gemini')) return Brain;
  if (name.toLowerCase().includes('deepseek')) return Sparkles;
  if (name.toLowerCase().includes('Cohere')) return FlaskConical;
  if (name.toLowerCase().includes('groq')) return Cpu;
  if (name.toLowerCase().includes('openai')) return Brain;
  return Brain; // Default icon
};

export const getActiveProviders = async (): Promise<AIProvider[]> => {
  try {
    const { data: providers, error } = await supabase
      .from('providers')
      .select('*')
      .eq('enabled', true)
      .order('name');

    if (error) throw error;

    return (providers || []).map(provider => ({
      id: provider.id,
      name: provider.name,
      icon: getIconForProvider(provider.name),
      free: provider.free,
      enabled: provider.enabled,
      description: provider.description
    }));
  } catch (error) {
    console.error('Error fetching providers:', error);
    return [];
  }
};

export const loadProviderPreferences = (): string[] => {
  try {
    const saved = localStorage.getItem('enabledProviders');
    if (saved) {
      const parsed = JSON.parse(saved);
      return Array.isArray(parsed) ? parsed : [];
    }
  } catch (error) {
    console.error('Error loading provider preferences:', error);
  }
  return [];
};

export const saveProviderPreferences = (enabledProviders: string[]): void => {
  try {
    localStorage.setItem('enabledProviders', JSON.stringify(enabledProviders));
  } catch (error) {
    console.error('Error saving provider preferences:', error);
  }
};