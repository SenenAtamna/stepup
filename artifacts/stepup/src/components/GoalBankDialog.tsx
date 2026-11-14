"use client";

import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Search, Plus, BookOpen } from 'lucide-react';
import {
  displayGoalCategory,
  displayGoalText,
  getGoalBankForProfession,
  searchGoalBank,
} from '@/utils/goal-bank';

function isKindergartenTeacher(profession?: string | null) {
  const normalized = profession?.trim().toLocaleLowerCase("he-IL") || "";
  return normalized.includes("גננ") || normalized.includes("kindergarten_teacher");
}

interface GoalBankDialogProps {
  onSelect: (goal: string) => void;
  profession?: string | null;
  age?: number | null;
}

const GoalBankDialog = ({ onSelect, profession, age }: GoalBankDialogProps) => {
  const [searchTerm, setSearchTerm] = useState("");
  const [open, setOpen] = useState(false);
  const [activeCategory, setActiveCategory] = useState("");
  const goalBank = getGoalBankForProfession(profession, age);
  const categories = Object.keys(goalBank);
  const selectedCategory = categories.includes(activeCategory)
    ? activeCategory
    : (categories[0] ?? "");
  const isSearching = searchTerm.trim().length > 0;
  const searchResults = searchGoalBank(goalBank, searchTerm);

  const handleSelect = (goal: string) => {
    onSelect(goal);
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="gap-2 text-primary border-primary/20 hover:bg-primary/5">
          <BookOpen className="w-4 h-4" />
          בנק מטרות מקצועי
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[600px] max-h-[80vh] flex flex-col p-0" dir="rtl">
        <DialogHeader className="p-6 pb-2">
          <DialogTitle className="text-xl font-bold flex items-center gap-2">
            <BookOpen className="text-primary" />
            {isKindergartenTeacher(profession) ? "מאגר מטרות לגננת" : "בנק מטרות מקצועי"}
          </DialogTitle>
          <div className="relative mt-4">
            <Search className="absolute right-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input 
              placeholder="חיפוש מטרה..." 
              className="pr-9 h-10 rounded-xl"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
        </DialogHeader>

        <Tabs
          value={selectedCategory}
          onValueChange={setActiveCategory}
          className="flex-1 overflow-hidden flex flex-col"
        >
          {!isSearching && (
            <TabsList className="mx-6 bg-slate-100 p-1 rounded-xl justify-start overflow-x-auto">
              {categories.map(category => (
                <TabsTrigger key={category} value={category} className="text-xs rounded-lg">
                  {displayGoalCategory(category)}
                </TabsTrigger>
              ))}
            </TabsList>
          )}

          <div className="flex-1 overflow-hidden p-6 pt-2">
            {isSearching ? (
              <ScrollArea className="h-[400px] pr-4">
                <div className="space-y-2">
                  {searchResults.length > 0 ? (
                    searchResults.map(({ category, goal }, idx) => (
                      <button
                        key={`${category}-${goal}-${idx}`}
                        type="button"
                        data-testid="goal-bank-search-result"
                        onClick={() => handleSelect(goal)}
                        className="w-full text-right p-3 rounded-xl border border-slate-100 hover:border-primary/30 hover:bg-primary/5 transition-all flex items-center justify-between gap-3 group"
                      >
                        <span className="flex-1">
                          <span className="block text-sm text-slate-700">
                            {displayGoalText(goal)}
                          </span>
                          <span className="mt-1 block text-xs text-slate-500">
                            {displayGoalCategory(category)}
                          </span>
                        </span>
                        <Plus className="w-4 h-4 shrink-0 text-slate-300 group-hover:text-primary" />
                      </button>
                    ))
                  ) : (
                    <p className="py-8 text-center text-sm text-slate-500" role="status">
                      לא נמצאו מטרות מתאימות
                    </p>
                  )}
                </div>
              </ScrollArea>
            ) : (
              Object.entries(goalBank).map(([category, goals]) => (
                <TabsContent key={category} value={category} className="h-full mt-0">
                  <ScrollArea className="h-[400px] pr-4">
                    <div className="space-y-2">
                      {goals.map((goal, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => handleSelect(goal)}
                          className="w-full text-right p-3 rounded-xl border border-slate-100 hover:border-primary/30 hover:bg-primary/5 transition-all flex items-center justify-between group"
                        >
                          <span className="text-sm text-slate-700">
                            {displayGoalText(goal)}
                          </span>
                          <Plus className="w-4 h-4 text-slate-300 group-hover:text-primary" />
                        </button>
                      ))}
                    </div>
                  </ScrollArea>
                </TabsContent>
              ))
            )}
          </div>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
};

export default GoalBankDialog;