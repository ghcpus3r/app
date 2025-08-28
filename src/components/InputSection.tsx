import React from 'react';
import { DivideIcon as LucideIcon } from 'lucide-react';

interface InputSectionProps {
  icon: LucideIcon;
  title: string;
  placeholder: string;
  onChange: (event: React.ChangeEvent<HTMLTextAreaElement>) => void;
}

export function InputSection({ icon: Icon, title, placeholder, onChange }: InputSectionProps) {
  return (
    <div className="bg-white overflow-hidden shadow-lg rounded-xl border border-gray-100 transition-all hover:shadow-xl hover:border-indigo-100">
      <div className="p-6">
        <div className="flex items-center space-x-3 mb-4">
          <div className="p-2 bg-indigo-50 rounded-lg">
            <Icon className="h-6 w-6 text-indigo-600" />
          </div>
          <h2 className="text-lg font-semibold text-gray-900">
            {title}
          </h2>
        </div>
        <div className="mt-4">
          <textarea
            className="w-full h-32 rounded-lg border-gray-200 shadow-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 transition-all resize-none"
            placeholder={placeholder}
            onChange={onChange}
          />
        </div>
      </div>
    </div>
  );
}