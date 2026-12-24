import { FormEvent, useState } from "react";
import type { Conversation, DeleteTarget, Project } from "../types";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  ComposeIcon,
  FolderIcon,
  PlusIcon,
  TrashIcon
} from "./Icons";

interface ProjectsSidebarProps {
  projects: Project[];
  allConversations: Conversation[];
  selectedProjectId: string;
  selectedConversationId: string;
  onSelectProject: (projectId: string) => void;
  onSelectConversation: (conversation: Conversation) => void;
  onCreateProject: (name: string) => Promise<void>;
  onCreateConversation: (projectId: string, title: string) => Promise<void>;
  onRequestDelete: (target: DeleteTarget) => void;
}

export default function ProjectsSidebar({
  projects,
  allConversations,
  selectedProjectId,
  selectedConversationId,
  onSelectProject,
  onSelectConversation,
  onCreateProject,
  onCreateConversation,
  onRequestDelete
}: ProjectsSidebarProps) {
  const [expandedProjects, setExpandedProjects] = useState<Record<string, boolean>>({});
  const [recentsOpen, setRecentsOpen] = useState(true);
  const [showNewProject, setShowNewProject] = useState(false);
  const [projectDraft, setProjectDraft] = useState("");
  const [newChatForProject, setNewChatForProject] = useState<string | null>(null);
  const [chatDraft, setChatDraft] = useState("");

  const isExpanded = (projectId: string) =>
    expandedProjects[projectId] !== undefined
      ? expandedProjects[projectId]
      : projectId === selectedProjectId;

  const toggleProject = (projectId: string) => {
    setExpandedProjects((prev) => ({
      ...prev,
      [projectId]: !isExpanded(projectId)
    }));
    onSelectProject(projectId);
  };

  const handleCreateProject = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = projectDraft.trim();
    if (!trimmed) {
      await onCreateProject("");
      return;
    }
    await onCreateProject(trimmed);
    setProjectDraft("");
    setShowNewProject(false);
  };

  const handleCreateChat = async (e: FormEvent, projectId: string) => {
    e.preventDefault();
    const trimmed = chatDraft.trim();
    if (!trimmed) {
      await onCreateConversation(projectId, "");
      return;
    }
    await onCreateConversation(projectId, trimmed);
    setChatDraft("");
    setNewChatForProject(null);
    setExpandedProjects((prev) => ({ ...prev, [projectId]: true }));
  };

  return (
    <aside className="cgpt-rail">
      {/* Projects Section — exact ChatGPT folder + nested chat layout */}
      <div className="cgpt-rail-group">
        <div className="cgpt-rail-header">
          <span>Projects</span>
          <button
            type="button"
            className="cgpt-icon-btn"
            title="New project"
            onClick={() => setShowNewProject((v) => !v)}
          >
            <PlusIcon size={14} />
          </button>
        </div>

        {showNewProject && (
          <form className="cgpt-inline-form cgpt-inline-form-col" onSubmit={handleCreateProject}>
            <input
              className="cgpt-inline-input"
              placeholder="Project name…"
              value={projectDraft}
              onChange={(e) => setProjectDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setShowNewProject(false);
                  setProjectDraft("");
                }
              }}
              autoFocus
            />
            <div className="cgpt-inline-actions">
              <button className="btn sm" type="submit">
                Create
              </button>
              <button
                className="btn secondary sm"
                type="button"
                onClick={() => {
                  setShowNewProject(false);
                  setProjectDraft("");
                }}
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        <div className="cgpt-list">
          {projects.length === 0 ? (
            <div className="cgpt-rail-empty">No projects yet. Click + to create one.</div>
          ) : (
            projects.map((project) => {
              const projectChats = allConversations.filter(
                (c) => (c.projectId ?? c.project?.id) === project.id
              );
              const open = isExpanded(project.id);

              return (
                <div key={project.id} className="cgpt-project-block">
                  <div
                    className={`cgpt-row cgpt-project-row ${
                      selectedProjectId === project.id && !selectedConversationId ? "active" : ""
                    }`}
                  >
                    <button
                      type="button"
                      className="cgpt-row-main"
                      onClick={() => toggleProject(project.id)}
                    >
                      <span className="cgpt-folder-ico">
                        <FolderIcon size={16} />
                      </span>
                      <span className="cgpt-row-label">{project.name}</span>
                    </button>

                    <div className="cgpt-row-actions">
                      <button
                        type="button"
                        className="cgpt-icon-btn"
                        title="New chat in project"
                        onClick={(e) => {
                          e.stopPropagation();
                          setExpandedProjects((prev) => ({ ...prev, [project.id]: true }));
                          setNewChatForProject(
                            newChatForProject === project.id ? null : project.id
                          );
                          setChatDraft("");
                        }}
                      >
                        <ComposeIcon size={13} />
                      </button>
                      <button
                        type="button"
                        className="cgpt-icon-btn danger"
                        title="Delete project"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRequestDelete({
                            type: "project",
                            id: project.id,
                            title: project.name
                          });
                        }}
                      >
                        <TrashIcon size={13} />
                      </button>
                    </div>
                  </div>

                  {open && (
                    <div className="cgpt-nested">
                      {newChatForProject === project.id && (
                        <form
                          className="cgpt-inline-form cgpt-inline-form-col"
                          onSubmit={(e) => void handleCreateChat(e, project.id)}
                        >
                          <input
                            className="cgpt-inline-input"
                            placeholder="Chat title…"
                            value={chatDraft}
                            onChange={(e) => setChatDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Escape") {
                                setNewChatForProject(null);
                                setChatDraft("");
                              }
                            }}
                            autoFocus
                          />
                          <div className="cgpt-inline-actions">
                            <button className="btn sm" type="submit">
                              Create
                            </button>
                            <button
                              className="btn secondary sm"
                              type="button"
                              onClick={() => {
                                setNewChatForProject(null);
                                setChatDraft("");
                              }}
                            >
                              Cancel
                            </button>
                          </div>
                        </form>
                      )}

                      {projectChats.length === 0 ? (
                        <div className="cgpt-nested-empty">No chats yet</div>
                      ) : (
                        projectChats.map((chat) => (
                          <div
                            key={chat.id}
                            className={`cgpt-row cgpt-nested-row ${
                              selectedConversationId === chat.id ? "active" : ""
                            }`}
                          >
                            <button
                              type="button"
                              className="cgpt-row-main"
                              onClick={() => onSelectConversation(chat)}
                            >
                              <span className="cgpt-row-label">{chat.title}</span>
                            </button>
                            <div className="cgpt-row-actions">
                              <button
                                type="button"
                                className="cgpt-icon-btn danger"
                                title="Delete chat"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onRequestDelete({
                                    type: "conversation",
                                    id: chat.id,
                                    title: chat.title
                                  });
                                }}
                              >
                                <TrashIcon size={13} />
                              </button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Recents Section — exact ChatGPT recents list */}
      <div className="cgpt-rail-group">
        <div className="cgpt-rail-header">
          <button
            type="button"
            className="cgpt-section-toggle"
            onClick={() => setRecentsOpen((v) => !v)}
          >
            <span>Recents</span>
            {recentsOpen ? <ChevronDownIcon size={13} /> : <ChevronRightIcon size={13} />}
          </button>

          <button
            type="button"
            className="cgpt-icon-btn"
            title="New chat in active project"
            onClick={() => {
              if (!selectedProjectId && projects[0]) {
                onSelectProject(projects[0].id);
                setNewChatForProject(projects[0].id);
                setExpandedProjects((prev) => ({ ...prev, [projects[0]!.id]: true }));
              } else if (selectedProjectId) {
                setNewChatForProject(selectedProjectId);
                setExpandedProjects((prev) => ({ ...prev, [selectedProjectId]: true }));
              } else {
                setShowNewProject(true);
              }
            }}
          >
            <ComposeIcon size={14} />
          </button>
        </div>

        {recentsOpen && (
          <div className="cgpt-list">
            {allConversations.length === 0 ? (
              <div className="cgpt-rail-empty">Recent chats will appear here.</div>
            ) : (
              allConversations.slice(0, 12).map((chat) => (
                <div
                  key={`recent-${chat.id}`}
                  className={`cgpt-row ${selectedConversationId === chat.id ? "active" : ""}`}
                >
                  <button
                    type="button"
                    className="cgpt-row-main"
                    onClick={() => onSelectConversation(chat)}
                  >
                    <span className="cgpt-row-label">{chat.title}</span>
                  </button>
                  <div className="cgpt-row-actions">
                    <button
                      type="button"
                      className="cgpt-icon-btn danger"
                      title="Delete chat"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRequestDelete({
                          type: "conversation",
                          id: chat.id,
                          title: chat.title
                        });
                      }}
                    >
                      <TrashIcon size={13} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
