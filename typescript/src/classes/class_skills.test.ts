import { describe, expect, it } from 'vitest';
import { getClassSkills, getClassTrainedSkills, latexClassSkills } from './class_skills';

describe('Class Skills Logic', () => {
  it('getClassSkills returns expected skills for Barbarian', () => {
    const skills = getClassSkills('Barbarian');
    expect(skills.includes('awareness')).toBeTruthy();
    expect(skills.includes('survival')).toBeTruthy();
    expect(skills.includes('knowledge_arcana')).toBeFalsy();
  });

  it('getClassTrainedSkills returns expected counts', () => {
    expect(getClassTrainedSkills('Rogue')).toBe(6);
    expect(getClassTrainedSkills('Wizard')).toBe(3);
    expect(getClassTrainedSkills('Ranger')).toBe(5);
  });

  it('latexClassSkills returns expected LaTeX output', () => {
    const output = latexClassSkills('Barbarian', 'Bbn');
    expect(output).toContain('\\cf{Bbn}{Class Skills}');
    expect(output).toContain('You have the following \\glossterm{class skills}:');
    expect(output).toContain('\\subparhead{Strength} Athletics, Might.');
  });
});
