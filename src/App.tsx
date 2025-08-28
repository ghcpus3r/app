import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import { Users, Calculator, MessageSquare, Settings, LogOut, FileText } from 'lucide-react';
import { InputSection } from './components/InputSection';
import { GradeTable } from './components/GradeTable';
import { AppreciationDialog } from './components/AppreciationDialog';
import { ProviderManagement } from './components/ProviderManagement';
import { LoginPage } from './components/LoginPage';
import { SignUpPage } from './components/SignUpPage';
import { calculateAverage, evaluateAverageComment, evaluateRegularity, getEvolution, calculateStandardDeviation } from './lib/calculations';
import { getCurrentSession, signOut, isAdmin as checkIsAdmin } from './lib/auth';
import { supabase } from './lib/supabaseClient';

interface Student {
  name: string;
  grades: (number | string)[];
  participation: string;
  additionalComment: string;
  previousAverages: number[];
  manualIrregular?: boolean;
}

function ProtectedRoute({ children, adminOnly = false }: { children: React.ReactNode, adminOnly?: boolean }) {
  const [loading, setLoading] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [userIsAdmin, setUserIsAdmin] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    const checkAuth = async () => {
      try {
        const session = await getCurrentSession();
        const adminStatus = await checkIsAdmin();

        setAuthenticated(!!session);
        setUserIsAdmin(adminStatus);

        if (!session) {
          navigate('/login');
        } else if (adminOnly && !adminStatus) {
          navigate('/');
        }
      } catch (error) {
        console.error('Auth check failed:', error);
        navigate('/login');
      } finally {
        setLoading(false);
      }
    };

    checkAuth();
  }, [navigate, adminOnly]);

  if (loading) {
    return <div>Chargement...</div>;
  }

  if (!authenticated || (adminOnly && !userIsAdmin)) {
    return null;
  }

  return <>{children}</>;
}

function MainApp() {
  const [students, setStudents] = useState<Student[]>([]);
  const [scales, setScales] = useState<number[]>([]);
  const [coefficients, setCoefficients] = useState<number[]>([]);
  const [useAutoRegularity, setUseAutoRegularity] = useState(true);
  const [showAIDialog, setShowAIDialog] = useState(false);
  const [showProviderManagement, setShowProviderManagement] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    const checkAdminStatus = async () => {
      const adminStatus = await checkIsAdmin();
      setIsAdmin(adminStatus);
    };
    checkAdminStatus();

    const { data: authListener } = supabase.auth.onAuthStateChange(async () => {
      checkAdminStatus();
    });

    return () => {
      authListener?.subscription?.unsubscribe();
    };
  }, []);

  const addStudents = (event: React.ChangeEvent<HTMLTextAreaElement>) => {
    const names = event.target.value.split('\n').filter(name => name.trim());
    const newStudents = names.map(name => ({
      name: name.trim(),
      grades: [],
      participation: '',
      additionalComment: '',
      previousAverages: [],
      manualIrregular: false
    }));
    setStudents(newStudents);
  };

  const addGrades = (event: React.ChangeEvent<HTMLTextAreaElement>) => {
    const lines = event.target.value.split('\n').filter(line => line.trim());
    const newGrades = lines.map(line => 
      line.split('\t').map(grade => {
        const trimmedGrade = grade.trim().toUpperCase();
        if (isNaN(parseFloat(trimmedGrade.replace(',', '.')))) {
          return trimmedGrade;
        }
        return parseFloat(trimmedGrade.replace(',', '.')) || 0;
      })
    );

    const newScales = new Array(newGrades[0]?.length || 0).fill(20);
    const newCoefficients = new Array(newGrades[0]?.length || 0).fill(1);

    setScales(newScales);
    setCoefficients(newCoefficients);
    setStudents(prev => 
      prev.map((student, i) => ({
        ...student,
        grades: newGrades[i] || []
      }))
    );
  };

  const addPreviousAverages = (event: React.ChangeEvent<HTMLTextAreaElement>) => {
    const lines = event.target.value.split('\n').filter(line => line.trim());
    const newAverages = lines.map(line =>
      line.split(',').map(val => parseFloat(val.trim()))
    );
    setStudents(prev =>
      prev.map((student, i) => ({
        ...student,
        previousAverages: newAverages[i] || []
      }))
    );
  };

  const handleManualIrregularChange = (index: number, value: boolean) => {
    if (index === -1) {
      setUseAutoRegularity(value);
    } else {
      setStudents(prev =>
        prev.map((student, i) =>
          i === index ? { ...student, manualIrregular: value } : student
        )
      );
    }
  };

  const getStudentAIData = useMemo(() => {
    return students.map((student) => {
      const averageStr = calculateAverage(student.grades, scales, coefficients);
      const average = parseFloat(averageStr);
      return {
        name: student.name,
        averageComment: !isNaN(average) ? evaluateAverageComment(averageStr) : '',
        evolution: !isNaN(average) ? getEvolution(average, student.previousAverages) : '',
        regularity: useAutoRegularity 
          ? evaluateRegularity(student.grades, scales, coefficients)
          : student.manualIrregular ? 'Résultats irréguliers' : '',
        participation: student.participation || '',
        comment: student.additionalComment || ''
      };
    });
  }, [students, scales, coefficients, useAutoRegularity]);

  const handleScaleChange = useCallback((index: number, value: number) => {
    const newScales = [...scales];
    newScales[index] = value;
    setScales(newScales);
  }, [scales]);

  const handleCoefficientChange = useCallback((index: number, value: number) => {
    const newCoeffs = [...coefficients];
    newCoeffs[index] = Math.max(0.5, value);
    setCoefficients(newCoeffs);
  }, [coefficients]);

  const handleParticipationChange = useCallback((index: number, value: string) => {
    const newStudents = [...students];
    newStudents[index].participation = value;
    setStudents(newStudents);
  }, [students]);

  const handleAdditionalCommentChange = useCallback((index: number, value: string) => {
    const newStudents = [...students];
    newStudents[index].additionalComment = value;
    setStudents(newStudents);
  }, [students]);

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white shadow">
        <div className="max-w-7xl mx-auto py-6 px-4 flex justify-between items-center">
          <h1 className="text-3xl font-bold text-gray-900">
            Gestion des appréciations scolaires
          </h1>
          <div className="flex items-center gap-4">
            {isAdmin && (
              <button
                onClick={() => setShowProviderManagement(true)}
                className="flex items-center gap-2 px-4 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors"
              >
                <Settings className="h-5 w-5" />
                Gérer les providers IA
              </button>
            )}
            <button
              onClick={() => signOut()}
              className="flex items-center gap-2 px-4 py-2 text-gray-600 hover:text-gray-900"
            >
              <LogOut className="h-5 w-5" />
              Déconnexion
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto py-6 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
          <InputSection
            icon={Users}
            title="Ajouter les élèves"
            placeholder="Un nom par ligne"
            onChange={addStudents}
          />
          <InputSection
            icon={Calculator}
            title="Ajouter les notes"
            placeholder="Coller les notes (format Excel)"
            onChange={addGrades}
          />
          <InputSection
            icon={FileText}
            title="Moyennes précédentes"
            placeholder="Moyennes précédentes (séparées par des virgules)"
            onChange={addPreviousAverages}
          />
        </div>

        <GradeTable
          students={students}
          scales={scales}
          coefficients={coefficients}
          useAutoRegularity={useAutoRegularity}
          onScaleChange={handleScaleChange}
          onCoefficientChange={handleCoefficientChange}
          onManualIrregularChange={handleManualIrregularChange}
          onParticipationChange={handleParticipationChange}
          onAdditionalCommentChange={handleAdditionalCommentChange}
          calculateAverage={(grades) => calculateAverage(grades, scales, coefficients)}
          calculateStandardDeviation={calculateStandardDeviation}
          evaluateRegularity={(grades) => evaluateRegularity(grades, scales, coefficients)}
          evaluateAverageComment={(avg) => evaluateAverageComment(avg.toString())}
          getEvolution={getEvolution}
        />

        {students.length > 0 && (
          <div className="mt-4 flex justify-end">
            <button
              onClick={() => setShowAIDialog(true)}
              className="inline-flex items-center px-4 py-2 border border-transparent text-sm font-medium rounded-md shadow-sm text-white bg-indigo-600 hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500"
            >
              <MessageSquare className="h-4 w-4 mr-2" />
              Générer les appréciations
            </button>
          </div>
        )}

        <AppreciationDialog
          open={showAIDialog}
          onOpenChange={setShowAIDialog}
          studentData={students}
          preparedData={getStudentAIData}
          autoGenerate={true}
          scales={scales}
          coefficients={coefficients}
        />

        <ProviderManagement
          open={showProviderManagement}
          onOpenChange={setShowProviderManagement}
        />
      </main>
    </div>
  );
}

function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/signup" element={<SignUpPage />} />
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <MainApp />
          </ProtectedRoute>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default App;