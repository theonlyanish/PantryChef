import React, { useState } from 'react';
import { Icons } from './icons';

const CookMode = ({ recipe, onClose, onFinish }) => {
  const [cookStep, setCookStep] = useState(0);

  if (!recipe?.steps?.length) return null;
  const step = recipe.steps[cookStep];
  const total = recipe.steps.length;

  return (
    <div className="fixed inset-0 bg-slate-900 text-white z-50 flex flex-col">
      <div className="flex justify-between items-center p-6 border-b border-slate-700">
        <div>
          <h2 className="text-lg font-black">{recipe.title}</h2>
          <p className="text-slate-400 text-sm">Step {cookStep + 1} of {total}</p>
        </div>
        <button
          onClick={onClose}
          className="p-3 bg-slate-800 rounded-xl hover:bg-slate-700 transition-colors"
        >
          <Icons.Close size={20} />
        </button>
      </div>

      <div className="flex-1 flex items-center justify-center overflow-auto p-6 md:p-12">
        <div className="max-w-2xl text-center space-y-8">
          <span className="text-6xl font-black text-slate-700 md:text-8xl">{String(cookStep + 1).padStart(2, '0')}</span>
          <p className="text-xl font-medium leading-relaxed md:text-2xl">{step.text}</p>
          {step.timer_seconds && (
            <div className="inline-flex items-center gap-2 bg-slate-800 px-6 py-3 rounded-xl">
              <Icons.Clock size={18} />
              <span className="font-bold">{Math.round(step.timer_seconds / 60)} min</span>
            </div>
          )}
        </div>
      </div>

      <div className="flex justify-between items-center p-6 border-t border-slate-700">
        <button
          onClick={() => setCookStep(s => Math.max(0, s - 1))}
          disabled={cookStep === 0}
          className="px-8 py-4 bg-slate-800 disabled:bg-slate-800/50 disabled:text-slate-600 rounded-2xl font-bold text-sm uppercase tracking-widest hover:bg-slate-700 transition-colors"
        >
          Previous
        </button>
        <div className="flex gap-1">
          {recipe.steps.map((_, i) => (
            <div
              key={i}
              className={`w-2 h-2 rounded-full transition-colors ${i === cookStep ? 'bg-teal-500' : i < cookStep ? 'bg-emerald-500' : 'bg-slate-700'}`}
            />
          ))}
        </div>
        {cookStep < total - 1 ? (
          <button
            onClick={() => setCookStep(s => s + 1)}
            className="px-8 py-4 bg-teal-600 rounded-2xl font-bold text-sm uppercase tracking-widest hover:bg-teal-500 transition-colors"
          >
            Next Step
          </button>
        ) : (
          <button
            onClick={onFinish}
            className="px-8 py-4 bg-emerald-600 rounded-2xl font-bold text-sm uppercase tracking-widest hover:bg-emerald-500 transition-colors"
          >
            Finish
          </button>
        )}
      </div>
    </div>
  );
};

export default CookMode;
